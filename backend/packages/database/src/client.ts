import { PrismaClient } from '@prisma/client';
import { logger } from '@orchestra/logger';

const log = logger.child({ module: 'database' });

// Prisma's $allModels extension callbacks are generic over every model, so
// their args cannot be expressed as one concrete type here. This alias keeps
// that unavoidable `any` in exactly one documented place.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PrismaExtensionArgs = any;
type SoftDeleteCallback = {
  model: string;
  args: PrismaExtensionArgs;
  query: (args: PrismaExtensionArgs) => Promise<PrismaExtensionArgs>;
};

/**
 * Prisma 6 no longer supports the legacy Prisma middleware API. Soft-delete
 * filtering is implemented with a Prisma query extension instead, preserving
 * the previous behavior for read operations without relying on removed APIs.
 */
class Database {
  private client: PrismaClient;
  private connected = false;

  constructor() {
    const baseClient = new PrismaClient({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
      ],
    });

    baseClient.$on('error', (event: { target?: string; message: string }) => {
      log.error({ target: event.target }, event.message);
    });

    baseClient.$on('warn', (event: { target?: string; message: string }) => {
      log.warn({ target: event.target }, event.message);
    });

    const modelsWithSoftDelete = new Set([
      'User',
      'Organization',
      'OrgMembership',
      'Project',
      'ProjectMember',
      'ApiKey',
      'Provider',
      'ProviderModel',
      'Notification',
      'RequestEvent',
      'SecurityEvent',
      'RecoveryEvent',
      'Budget',
      'Configuration',
    ]);

    this.client = baseClient.$extends({
      query: {
        $allModels: {
          async findMany({ model, args, query }: SoftDeleteCallback) {
            if (modelsWithSoftDelete.has(model)) {
              args.where = { ...args.where, deletedAt: args.where?.deletedAt ?? null };
            }
            return query(args);
          },
          async findFirst({ model, args, query }: SoftDeleteCallback) {
            if (modelsWithSoftDelete.has(model)) {
              args.where = { ...args.where, deletedAt: args.where?.deletedAt ?? null };
            }
            return query(args);
          },
          async findUnique({ model, args, query }: SoftDeleteCallback) {
            const result = (await query(args)) as { deletedAt?: Date | null } | null;
            if (modelsWithSoftDelete.has(model) && result?.deletedAt !== null) {
              return null;
            }
            return result;
          },
          async findUniqueOrThrow({ model, args, query }: SoftDeleteCallback) {
            const result = (await query(args)) as { deletedAt?: Date | null } | null;
            if (modelsWithSoftDelete.has(model) && result?.deletedAt !== null) {
              throw new Error(`${model} record not found`);
            }
            return result;
          },
        },
      },
    }) as unknown as PrismaClient;
  }

  async connect(): Promise<void> {
    if (this.connected) return;
    await this.client.$connect();
    this.connected = true;
    log.info('Database connected');
  }

  async disconnect(): Promise<void> {
    if (!this.connected) return;
    await this.client.$disconnect();
    this.connected = false;
    log.info('Database disconnected');
  }

  async healthCheck(): Promise<void> {
    await this.client.$queryRaw`SELECT 1`;
  }

  getClient(): PrismaClient {
    return this.client;
  }

  isConnected(): boolean {
    return this.connected;
  }
}

export const database = new Database();
export const prisma = database.getClient();
