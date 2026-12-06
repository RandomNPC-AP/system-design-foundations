/**
 * Static curriculum metadata. Mirrors ROADMAP.md.
 * Zero-drift rule: never add built / completed flags here.
 * isBuilt comes from src/chapters/registry.ts, isCompleted from localStorage.
 */

export type PhaseId = 0 | 1 | 2;

export interface PhaseInfo {
  id: PhaseId;
  label: string;
  short: string;
  blurb: string;
}

export interface RoadmapModule {
  /** 'F01'..'F33' */
  id: string;
  /** Chapter id, URL segment and spec slug. */
  slug: string;
  title: string;
  phase: PhaseId;
  /** Display label of the Mastery module(s), e.g. 'M01' or 'B1/B2'. '' when there is no bridge. */
  bridgeLabel: string;
  /** Mastery chapter slugs this module bridges to. Empty when there is no bridge. */
  masterySlugs: string[];
}

export const PHASES: PhaseInfo[] = [
  { id: 0, label: 'Phase 0: 101 Prerequisites', short: 'Phase 0', blurb: 'Requests, APIs, scaling, databases, concurrency, security and estimation.' },
  { id: 1, label: 'Phase 1: Core Systems', short: 'Phase 1', blurb: 'Replication, sharding, caching, queues, clocks and transactions at toy scale.' },
  { id: 2, label: 'Phase 2: Under the Hood & Production', short: 'Phase 2', blurb: 'Storage engines, consensus, streams, analytics and overload control.' },
];

const B = 'ddia-05-replication';
const B2 = 'ddia-06-replication';

function m(id: string, slug: string, title: string, phase: PhaseId, bridgeLabel = '', masterySlugs: string[] = []): RoadmapModule {
  return { id, slug, title, phase, bridgeLabel, masterySlugs };
}

export const ROADMAP: RoadmapModule[] = [
  // Phase 0
  m('F01', 'f01-internet-request', 'How a Request Travels: DNS, IP, TCP/UDP, TLS, HTTP', 0),
  m('F02', 'f02-apis-and-protocols', 'APIs & Communication: REST, gRPC, GraphQL, Polling, SSE, WebSockets', 0, 'M08', ['mastery-08-chat-system']),
  m('F03', 'f03-scaling-and-load-balancers', 'Scaling 101: Vertical vs. Horizontal, Statelessness & Load Balancers', 0, 'M23', ['mastery-23-overload-control']),
  m('F04', 'f04-sql-and-indexes', 'Databases 101: Tables, Joins, Indexes & How Queries Run', 0, 'M13', ['mastery-13-storage-engines']),
  m('F05', 'f05-nosql-101', 'NoSQL 101: Key-Value, Document, Wide-Column & Graph', 0, 'M02', ['mastery-02-distributed-kv-store']),
  m('F06', 'f06-concurrency-and-async', 'Threads, Connection Pools, Async I/O & Background Workers', 0, 'M05', ['mastery-05-logs-and-queues']),
  m('F07', 'f07-auth-and-security', 'Auth & Trust Basics: Sessions vs. JWT, OAuth2, HTTPS, Basic Rate Limits', 0, 'M24', ['mastery-24-api-gateway-rate-limiter']),
  m('F08', 'f08-estimation-and-latency', 'Latency Numbers, Throughput, Storage Math & p50 vs. p99', 0, 'M23', ['mastery-23-overload-control']),
  // Phase 1
  m('F09', 'f09-replication-101', 'Replication 101', 1, 'B1/B2', [B, B2]),
  m('F10', 'f10-sharding-101', 'Sharding 101', 1, 'M01', ['mastery-01-partitioning']),
  m('F11', 'f11-kv-store-101', 'Key-Value Store 101', 1, 'M02', ['mastery-02-distributed-kv-store']),
  m('F12', 'f12-caching-101', 'Caching 101', 1, 'M03', ['mastery-03-caching']),
  m('F13', 'f13-news-feed-101', 'News Feed 101', 1, 'M04', ['mastery-04-news-feed']),
  m('F14', 'f14-queues-and-kafka-101', 'Queues & Kafka 101', 1, 'M05', ['mastery-05-logs-and-queues']),
  m('F15', 'f15-notifications-101', 'Notifications 101', 1, 'M06', ['mastery-06-notification-system']),
  m('F16', 'f16-time-and-ids-101', 'Time & IDs 101', 1, 'M07', ['mastery-07-clocks-and-ids']),
  m('F17', 'f17-chat-system-101', 'Chat System 101', 1, 'M08', ['mastery-08-chat-system']),
  m('F18', 'f18-transactions-acid-101', 'Transactions & ACID 101', 1, 'M09', ['mastery-09-isolation-levels']),
  m('F19', 'f19-booking-system-101', 'Booking System 101', 1, 'M10', ['mastery-10-reservation-system']),
  m('F20', 'f20-object-storage-cdn-101', 'Object Storage & CDN 101', 1, 'M11', ['mastery-11-object-storage-cdn']),
  m('F21', 'f21-video-streaming-101', 'Video Streaming 101', 1, 'M12', ['mastery-12-video-streaming']),
  // Phase 2
  m('F22', 'f22-storage-engines-101', 'Storage Engines 101', 2, 'M13', ['mastery-13-storage-engines']),
  m('F23', 'f23-metrics-tsdb-101', 'Metrics & Time-Series Stores 101', 2, 'M14', ['mastery-14-metrics-tsdb']),
  m('F24', 'f24-consensus-raft-101', 'Consensus & Raft 101', 2, 'M15', ['mastery-15-consensus']),
  m('F25', 'f25-job-scheduler-101', 'Job Scheduler 101', 2, 'M16', ['mastery-16-job-scheduler']),
  m('F26', 'f26-distributed-txns-101', 'Distributed Transactions 101', 2, 'M17', ['mastery-17-distributed-transactions']),
  m('F27', 'f27-payments-ledger-101', 'Payments & Ledger 101', 2, 'M18', ['mastery-18-payments-ledger']),
  m('F28', 'f28-stream-processing-101', 'Stream Processing 101', 2, 'M19', ['mastery-19-stream-processing']),
  m('F29', 'f29-realtime-analytics-101', 'Real-Time Analytics 101', 2, 'M20', ['mastery-20-ad-click-aggregation']),
  m('F30', 'f30-olap-warehouses-101', 'OLAP & Warehouses 101', 2, 'M21', ['mastery-21-columnar-olap']),
  m('F31', 'f31-analytics-pipeline-101', 'Analytics Pipeline 101', 2, 'M22', ['mastery-22-multitenant-analytics']),
  m('F32', 'f32-observability-overload-101', 'Observability & Overload 101', 2, 'M23', ['mastery-23-overload-control']),
  m('F33', 'f33-api-gateway-ratelimit-101', 'API Gateway & Rate Limiting 101', 2, 'M24', ['mastery-24-api-gateway-rate-limiter']),
];

export function phaseDir(phase: PhaseId): string {
  return `phase${phase}`;
}
