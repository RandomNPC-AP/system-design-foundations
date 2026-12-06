import type { ChapterMeta } from './types';

/**
 * The only place chapters are registered. A roadmap module counts as "built"
 * when its slug appears here.
 */
export const chapters: ChapterMeta[] = [
  {
    id: 'f01-internet-request',
    moduleId: 'F01',
    phase: 0,
    title: 'How a Request Travels: DNS, IP, TCP/UDP, TLS, HTTP',
    summary: 'What happens between typing a name and seeing a page, and why every step costs a round trip.',
    load: () => import('./phase0/f01-internet-request'),
  },
  {
    id: 'f02-apis-and-protocols',
    moduleId: 'F02',
    phase: 0,
    title: 'APIs & Communication: REST, gRPC, GraphQL, Polling, SSE, WebSockets',
    summary: 'How an app asks a server for things, and how it hears about changes: by asking again, or by being told.',
    load: () => import('./phase0/f02-apis-and-protocols'),
  },
  {
    id: 'f03-scaling-and-load-balancers',
    moduleId: 'F03',
    phase: 0,
    title: 'Scaling 101: Vertical vs. Horizontal, Statelessness & Load Balancers',
    summary: 'Why one server stops being enough, how a load balancer spreads requests over many, and how to survive losing one.',
    load: () => import('./phase0/f03-scaling-and-load-balancers'),
  },
  {
    id: 'f04-sql-and-indexes',
    moduleId: 'F04',
    phase: 0,
    title: 'Databases 101: Tables, Joins, Indexes & How Queries Run',
    summary: 'How a database finds your rows: tables and keys, joins, and why an index turns a million checks into about twenty.',
    load: () => import('./phase0/f04-sql-and-indexes'),
  },
  {
    id: 'f05-nosql-101',
    moduleId: 'F05',
    phase: 0,
    title: 'NoSQL 101: Key-Value, Document, Wide-Column & Graph',
    summary: 'Four ways to store data in the shape of your main question, and what each one gives up compared with SQL.',
    load: () => import('./phase0/f05-nosql-101'),
  },
  {
    id: 'f06-concurrency-and-async',
    moduleId: 'F06',
    phase: 0,
    title: 'Threads, Connection Pools, Async I/O & Background Workers',
    summary: 'Why a server spends most of its time waiting, how threads, an event loop and connection pools let many requests wait at once, and why slow jobs belong in the background.',
    load: () => import('./phase0/f06-concurrency-and-async'),
  },
  {
    id: 'f07-auth-and-security',
    moduleId: 'F07',
    phase: 0,
    title: 'Auth & Trust Basics: Sessions vs. JWT, OAuth2, HTTPS, Basic Rate Limits',
    summary: 'How a server learns who you are once, remembers it on every request, lets you take it back, and keeps guessers slow.',
    load: () => import('./phase0/f07-auth-and-security'),
  },
  {
    id: 'f08-estimation-and-latency',
    moduleId: 'F08',
    phase: 0,
    title: 'Latency Numbers, Throughput, Storage Math & p50 vs. p99',
    summary: 'Turn "10,000 users" into requests per second and gigabytes, and see why p99 matters more than the average when a page waits on many calls.',
    load: () => import('./phase0/f08-estimation-and-latency'),
  },
  {
    id: 'f09-replication-101',
    moduleId: 'F09',
    phase: 1,
    title: 'Replication 101',
    summary: 'One leader takes every write and followers copy it: choose how long a write waits, what a reader may miss, and what a crash can lose.',
    load: () => import('./phase1/f09-replication-101'),
  },
  {
    id: 'f10-sharding-101',
    moduleId: 'F10',
    phase: 1,
    title: 'Sharding 101',
    summary: 'Split one table across machines with a shard key, and see the cost of each split: hot shards, scattered queries and data that moves when you grow.',
    load: () => import('./phase1/f10-sharding-101'),
  },
  {
    id: 'f11-kv-store-101',
    moduleId: 'F11',
    phase: 1,
    title: 'Key-Value Store 101',
    summary: 'Build a key-value store from a hash ring and three leaderless copies: a write waits for W copies, a read asks R, and R + W > 3 makes them overlap.',
    load: () => import('./phase1/f11-kv-store-101'),
  },
  {
    id: 'f12-caching-101',
    moduleId: 'F12',
    phase: 1,
    title: 'Caching 101',
    summary: 'Keep a small, fast copy of popular data in front of the database, and see how hit ratio, expiry and a hot key refill change latency, database load and staleness.',
    load: () => import('./phase1/f12-caching-101'),
  },
  {
    id: 'f13-news-feed-101',
    moduleId: 'F13',
    phase: 1,
    title: 'News Feed 101',
    summary: 'Build a home feed by pulling at open, pushing at post, or a hybrid, count the work each does, and see why one account with a million followers changes the design.',
    load: () => import('./phase1/f13-news-feed-101'),
  },
  {
    id: 'f14-queues-and-kafka-101',
    moduleId: 'F14',
    phase: 1,
    title: 'Queues & Kafka 101',
    summary: 'Put a broker between the code that sends work and the code that does it, compare a queue with a log like Kafka, and work out partitions, consumer lag and crash duplicates.',
    load: () => import('./phase1/f14-queues-and-kafka-101'),
  },
  {
    id: 'f15-notifications-101',
    moduleId: 'F15',
    phase: 1,
    title: 'Notifications 101',
    summary: 'Follow one event to a buzz on a phone: preferences, channels, device tokens, provider limits, retries, duplicates, priority and the gap between sent and seen.',
    load: () => import('./phase1/f15-notifications-101'),
  },
  {
    id: 'f16-time-and-ids-101',
    moduleId: 'F16',
    phase: 1,
    title: 'Time & IDs 101',
    summary: 'See why machine clocks disagree, why sorting by timestamp can put a reply before its question, and how to hand out unique ids from many machines without one counter.',
    load: () => import('./phase1/f16-time-and-ids-101'),
  },
];

export function findChapter(id: string | undefined): ChapterMeta | undefined {
  return chapters.find((c) => c.id === id);
}
