# 🛡️ Distributed Rate Limiter Patterns

A robust implementation of the two most critical rate-limiting algorithms used in distributed systems: **Sliding Window Log** and **Token Bucket**.

Built with **Node.js (TypeScript)** and **Redis** (utilizing Lua scripts for atomicity).

## ⚡ Quick Comparison

| Algorithm | Type | Philosophy | Best For |
| :--- | :--- | :--- | :--- |
| **Sliding Window Log** | Queue / Array | *"Strict Security"* | **DDoS Protection**, Anti-Spam, strict frequency limits. |
| **Token Bucket** | Counter / Math | *"User Friendly"* | **Public APIs**, Billing quotas, systems allowing traffic bursts. |

---

## 🧩 The Algorithms

### 1. Sliding Window Log (The "Strict" Limiter)
**File:** `src/sliding-window.ts`

This approach stores the exact timestamp of every request in a Redis Sorted Set (`ZSET`). It acts like a moving window frame over a conveyor belt of time.

**How it works:**
1.  **Slide:** Remove timestamps older than `Now - WindowSize`.
2.  **Count:** If the number of remaining timestamps < Limit, allow request.
3.  **Add:** Insert current timestamp.

```text
[Timeline] -------------------------------------------->
             |   Inside Window (60s)   |
Requests:    [  req1   req2   req3  ]    req4 (Expired)
               ^
               |
        Window slides right ->

```

* Pros: 100% accurate. Smooths out traffic boundaries perfectly.

* Cons: Higher memory usage (stores O(N) timestamps per user).

### 2. Token Bucket (The "Burst" Limiter)
**File:** src/token-bucket.ts

This approach mimics a physical bucket holding tokens. We use a Redis Lua Script to make the "Refill + Consume" logic atomic.

How it works:

1. Refill: Calculate tokens based on time passed: NewTokens = TimeElapsed * Rate.

2. Burst: If the user waited a long time, they can accumulate tokens up to MaxCapacity.

3. Consume: If Tokens >= 1, decrement and allow.


```text
(Refill: 1 token/sec)
             |
             v
      [  Token  ]
      [  Token  ]  <-- Capacity Limit (10)
      [  Token  ]
      \_______/
          |
          v
    (Request takes 1)

```

* Pros: extremely memory efficient (O(1) space). Allows short bursts of traffic (great for APIs).
* Cons:  Slightly complex implementation (requires Lua for distributed locking).



## Installation & Setup
1. Prerequisites
You need Node.js and a running Redis instance.

Start Redis (Docker):
```bash
docker run --name my-redis -p 6379:6379 -d redis
```

2. Install dependencies
bun add 

## 🚀 Usage

You can run either algorithm using the predefined scripts.

### 1. Run Sliding Window (Strict)
```bash
bun run start:sliding
```

Test it: Run this multiple times. After 10 requests in 1 minute, you will get a 429 error.
```bash
curl http://localhost:3000
```
### 2. Run Token Bucket (Burst Friendly)
```bash
bun run start:token
```
Test the Burst: Wait 10 seconds for the bucket to fill, then fire 10 requests instantly. They will all pass.
```bash
# PowerShell Burst Test
1..10 | % { curl http://localhost:3000 }
```
