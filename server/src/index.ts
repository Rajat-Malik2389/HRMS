import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';

/** Connects to MongoDB first, then starts listening for requests. */
const start = async () => {
  await connectDB(env.MONGODB_URI);
  const server = createApp().listen(env.PORT, () => {
    console.log(`🚀 API running on http://localhost:${env.PORT}`);
  });

  // Graceful shutdown: finish in-flight requests and close the DB connection
  // when the host (Render, Docker, Ctrl+C) stops the process.
  const shutdown = (signal: string) => {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

start().catch((err) => {
  console.error('❌ Failed to start server:', err);
  process.exit(1);
});
