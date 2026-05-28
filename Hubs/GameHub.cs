using Microsoft.AspNetCore.SignalR;
using PoliticianFighter.Models;
using System.Collections.Concurrent;

namespace PoliticianFighter.Hubs
{
    public class GameHub : Hub
    {
        // Thread-safe dictionary storing all active rooms
        private static ConcurrentDictionary<string, GameState> Rooms = new ConcurrentDictionary<string, GameState>();
        private static object _lock = new object();

        public async Task JoinRoom(string inputRoomId, string playerName, string characterType)
        {
            string roomId = string.IsNullOrWhiteSpace(inputRoomId) ? GenerateRoomId() : inputRoomId.ToUpper();

            if (!Rooms.ContainsKey(roomId))
            {
                Rooms.TryAdd(roomId, new GameState { RoomId = roomId });
            }

            var room = Rooms[roomId];

            if (room.Players.Count >= 2)
            {
                await Clients.Caller.SendAsync("Error", "Pokój jest już pełny!");
                return;
            }

            await Groups.AddToGroupAsync(Context.ConnectionId, roomId);

            // Add player
            var player = new Player
            {
                ConnectionId = Context.ConnectionId,
                Name = playerName,
                CharacterType = characterType,
                X = room.Players.Count == 0 ? 300 : 900, // Player 1 on left, Player 2 on right
                Y = 500,
                IsFacingRight = room.Players.Count == 0
            };
            
            room.Players[Context.ConnectionId] = player;

            if (room.Players.Count == 2)
            {
                room.GameStarted = true;
                await Clients.Group(roomId).SendAsync("GameStarted", roomId, room);
            }
            else
            {
                await Clients.Group(roomId).SendAsync("WaitingForOpponent", roomId, room);
            }
        }

        public async Task UpdatePosition(string roomId, float x, float y, bool isFacingRight)
        {
            if (Rooms.TryGetValue(roomId, out var room) && room.Players.ContainsKey(Context.ConnectionId))
            {
                room.Players[Context.ConnectionId].X = x;
                room.Players[Context.ConnectionId].Y = y;
                room.Players[Context.ConnectionId].IsFacingRight = isFacingRight;

                // Broadcast to others
                var otherPlayers = room.Players.Keys.Where(k => k != Context.ConnectionId).ToList();
                await Clients.Clients(otherPlayers).SendAsync("PlayerMoved", Context.ConnectionId, x, y, isFacingRight);
            }
        }

        public async Task PlayerAttack(string roomId)
        {
             if (Rooms.TryGetValue(roomId, out var room) && room.Players.ContainsKey(Context.ConnectionId))
             {
                 var player = room.Players[Context.ConnectionId];
                 player.IsAttacking = true;
                 
                 var otherPlayers = room.Players.Keys.Where(k => k != Context.ConnectionId).ToList();
                 await Clients.Clients(otherPlayers).SendAsync("PlayerAttacked", Context.ConnectionId);

                 // Simple reset after short time (basic server-side acknowledgement)
                 Task.Delay(300).ContinueWith(_ => player.IsAttacking = false);
             }
        }

        public async Task SpawnProjectile(string roomId, float startX, float startY, float vX, float vY)
        {
             if (Rooms.TryGetValue(roomId, out var room) && room.Players.ContainsKey(Context.ConnectionId))
             {
                 var projectile = new Projectile 
                 {
                     OwnerConnectionId = Context.ConnectionId,
                     X = startX,
                     Y = startY,
                     VelocityX = vX,
                     VelocityY = vY
                 };
                 room.Projectiles.Add(projectile);

                 // Inform all clients in the room to spawn the object
                 await Clients.Group(roomId).SendAsync("ProjectileSpawned", projectile);
             }
        }

        public async Task TakeDamage(string roomId, string damagedPlayerId, int amount)
        {
             if (Rooms.TryGetValue(roomId, out var room) && room.Players.ContainsKey(damagedPlayerId))
             {
                 var victim = room.Players[damagedPlayerId];
                 victim.Health -= amount;
                 if (victim.Health < 0) victim.Health = 0;

                 await Clients.Group(roomId).SendAsync("PlayerTookDamage", damagedPlayerId, victim.Health);
                 
                 if (victim.Health == 0)
                 {
                     await Clients.Group(roomId).SendAsync("GameOver", Context.ConnectionId); // caller is winner
                 }
             }
        }

        public override async Task OnDisconnectedAsync(Exception? exception)
        {
            foreach (var room in Rooms.Values)
            {
                if (room.Players.ContainsKey(Context.ConnectionId))
                {
                    room.Players.Remove(Context.ConnectionId);
                    room.GameStarted = false;
                    await Clients.Group(room.RoomId).SendAsync("PlayerDisconnected", Context.ConnectionId);
                    
                    if (room.Players.Count == 0)
                    {
                        Rooms.TryRemove(room.RoomId, out _);
                    }
                    break;
                }
            }
            await base.OnDisconnectedAsync(exception);
        }

        private string GenerateRoomId()
        {
            const string chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
            var random = new Random();
            return new string(Enumerable.Repeat(chars, 4).Select(s => s[random.Next(s.Length)]).ToArray());
        }
    }
}
