// index.ts
const mode = process.env.MODE || 'sliding'; // Default to sliding window

console.log(`Hello via Bun! [Starting in ${mode} mode]`);

let app;

if (mode === 'token') {
  // Dynamic import
  const module = await import('./src/token-bucket');
  app = module.app;
} else {
  const module = await import('./src/sliding-window');
  app = module.app;
}

app.listen(3000, () => {
  console.log(`🚀 ${mode === 'token' ? 'Token Bucket' : 'Sliding Window'} Limiter running on port 3000`);
});