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
];

export function findChapter(id: string | undefined): ChapterMeta | undefined {
  return chapters.find((c) => c.id === id);
}
