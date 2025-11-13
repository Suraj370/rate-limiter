import express, {type Request,type Response,type NextFunction } from 'express';
import Redis from 'ioredis';

export const app = express();

// 1. Connect to Redis
const redis = new Redis({
  retryStrategy: (times) => Math.min(times * 50, 2000)
});

// 2. Define the Atomic Lua Script
// This script does the Math: (OldTokens + (TimePassed * Rate))
const TOKEN_BUCKET_SCRIPT = `
  local key = KEYS[1]
  local capacity = tonumber(ARGV[1])
  local refillRate = tonumber(ARGV[2]) -- tokens per millisecond
  local now = tonumber(ARGV[3])
  local requested = tonumber(ARGV[4])

  -- Fetch current state (tokens left, last time we refilled)
  local info = redis.call('HMGET', key, 'tokens', 'last_refill')
  local currentTokens = tonumber(info[1])
  local lastRefill = tonumber(info[2])

  -- Initialize if this is the first time seeing this user
  if not currentTokens then
    currentTokens = capacity
    lastRefill = now
  end

  -- REFILL LOGIC
  local elapsed = math.max(0, now - lastRefill)
  local tokensToAdd = elapsed * refillRate
  
  -- Update tokens (clamp to max capacity)
  local newTokens = math.min(capacity, currentTokens + tokensToAdd)

  -- CONSUME LOGIC
  local allowed = 0
  if newTokens >= requested then
    newTokens = newTokens - requested
    allowed = 1
  end

  -- Save new state to Redis
  redis.call('HMSET', key, 'tokens', newTokens, 'last_refill', now)
  
  -- Set expiry so unused keys disappear after 60 seconds
  redis.call('EXPIRE', key, 60)

  return allowed
`;

// Register the script with ioredis so we can call it like a function
redis.defineCommand('requestToken', {
  numberOfKeys: 1,
  lua: TOKEN_BUCKET_SCRIPT,
});

// Add Type definition for the custom command
declare module 'ioredis' {
  interface Redis {
    requestToken(key: string, capacity: number, rate: number, now: number, requested: number): Promise<number>;
  }
}

// 3. Configuration
const BUCKET_CAPACITY = 10;    // Max 10 tokens
const REFILL_RATE_PER_SEC = 1; // 1 token per second
const REFILL_RATE_MS = REFILL_RATE_PER_SEC / 1000; // Lua needs ms precision

// 4. The Middleware
const tokenBucketLimiter = async (req: Request, res: Response, next: NextFunction) => {
  const userId = req.headers['user-id'] || 'default-user';
  const key = `bucket:${userId}`;
  const now = Date.now();

  try {
    // Call the Lua script
    // Returns 1 if allowed, 0 if blocked
    const result = await redis.requestToken(key, BUCKET_CAPACITY, REFILL_RATE_MS, now, 1);

    if (result === 1) {
      // Add headers to be nice to the client
      res.set('X-RateLimit-Policy', 'TokenBucket');
      next();
    } else {
      res.status(429).json({ 
        error: 'Too Many Requests', 
        message: 'Your token bucket is empty. Wait for a refill.' 
      });
    }
  } catch (error) {
    console.error("Redis Script Error:", error);
    // In production, you usually allow traffic if Redis fails (Fail Open)
    next();
  }
};

app.use(tokenBucketLimiter);

app.get('/', (req, res) => {
  res.send('<h1>Request Allowed</h1><p>You took a token!</p>');
});

