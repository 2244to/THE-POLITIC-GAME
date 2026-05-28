using PoliticianFighter.Hubs;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddSignalR();

// Ensure the server listens to the correct PORT assigned by Render 
// instead of default Localhost which blocks external connections.
var port = Environment.GetEnvironmentVariable("PORT") ?? "5217";
builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

var app = builder.Build();

// Configure the HTTP request pipeline.
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapHub<GameHub>("/gameHub");

app.Run();
