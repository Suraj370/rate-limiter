import express, { type Request, type Response,type  NextFunction } from 'express';
import Redis from 'ioredis';

const redis = new Redis();
export const app = express();

// Configuration
const WINDOW_SIZE_MS = 60 * 1000; 
const MAX_REQUESTS = 10;

const slidingWindowLimiter = async (req: Request, res: Response, next: NextFunction) => {
  const userId = req.headers['user-id'] || req.ip;
  const key = `limiter:${userId}`;
  const now = Date.now();
  const windowStart = now - WINDOW_SIZE_MS;

  try {
    const multi = redis.multi();

    // 1. Slide Window Right: Remove timestamps older than the window
    multi.zremrangebyscore(key, 0, windowStart);

    // 2. Add Current: Add current timestamp to the log
    const uniqueMember = `${now}-${Math.random()}`; 
    multi.zadd(key, now, uniqueMember);

    // 3. Count: Get the size of the log
    multi.zcard(key);

    // 4. Cleanup: Set expiry so unused keys don't fill RAM
    multi.expire(key, 60); 

    const results = await multi.exec();
    
    // results[2] corresponds to the ZCARD command
    const requestCount = results?.[2]?.[1] as number;

    if (requestCount > MAX_REQUESTS) {
       return res.status(429).json({ error: 'Too Many Requests' });
    }

    next();
  } catch (error) {
    console.error("Redis Error", error);
    next();
  }
};



app.use(slidingWindowLimiter);

app.get('/', (req, res) => {
  res.send('<h1>Success!</h1><p>You passed the sliding window rate limit.</p>');
});
