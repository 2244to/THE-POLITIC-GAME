namespace PoliticianFighter.Models
{
    public class Player
    {
        public string ConnectionId { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public float X { get; set; } = 400; // Center screen default
        public float Y { get; set; } = 500; // Ground level
        public int Health { get; set; } = 100;
        public string CharacterType { get; set; } = "tusk"; // 'tusk', 'kaczynski'
        public bool IsFacingRight { get; set; } = true;
        
        // Fighting flags
        public bool IsTakingDamage { get; set; } = false;
        public bool IsAttacking { get; set; } = false;
    }

    public class Projectile
    {
        public string Id { get; set; } = Guid.NewGuid().ToString();
        public string OwnerConnectionId { get; set; } = string.Empty; 
        public float X { get; set; }
        public float Y { get; set; }
        public float VelocityX { get; set; }
        public float VelocityY { get; set; }
        public float Rotation { get; set; }
        public bool IsActive { get; set; } = true;
    }

    public class GameState
    {
        public string RoomId { get; set; } = string.Empty;
        public Dictionary<string, Player> Players { get; set; } = new Dictionary<string, Player>();
        public List<Projectile> Projectiles { get; set; } = new List<Projectile>();
        
        public bool GameStarted { get; set; } = false;
    }
}
