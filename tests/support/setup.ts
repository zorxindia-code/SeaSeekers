// Runs before every test file: the same settings each time, whatever the machine's own .env says
process.env.AUTH_SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.LOG_LEVEL = "silent"; // pino: no log lines in the test output (tests that check logging make their own logger)
delete process.env.PROXY_HOPS;
delete process.env.CLOUDINARY_URL;
delete process.env.CLOUDINARY_CLOUD;
