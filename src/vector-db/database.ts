/**
 * PostgreSQL database connection and client with pgvector support
 */

import pg from 'pg';
import { postgresConfig } from '../config/index.js';
import { logger } from '../utils/logger.js';

const { Pool } = pg;

/**
 * PostgreSQL connection pool with pgvector support
 * This class manages database connections and provides a client for executing queries
 */
export class VectorDatabase {
  private pool: pg.Pool | null = null;
  private isConnected = false;

  constructor() {
    // Initialize but don't connect yet
  }

  /**
   * Create and configure the PostgreSQL connection pool
   */
  async connect(): Promise<void> {
    if (this.isConnected) {
      logger.warn('VectorDatabase: Already connected');
      return;
    }

    try {
      // Create connection pool with configuration
      this.pool = new Pool({
        host: postgresConfig.host,
        port: postgresConfig.port,
        database: postgresConfig.database,
        user: postgresConfig.username,
        password: postgresConfig.password,
        ssl: postgresConfig.ssl,
        max: postgresConfig.maxConnections,
        idleTimeoutMillis: postgresConfig.idleTimeoutMs,
        connectionTimeoutMillis: postgresConfig.connectionTimeoutMs,
        
        // Additional PostgreSQL pool configuration
        allowExitOnIdle: true, // Allow process to exit when pool is idle
      });

      // Test the connection
      const client = await this.pool.connect();
      
      // Verify pgvector extension is available
      const extensionResult = await client.query(
        "SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname = 'vector') AS has_vector"
      );
      
      if (!extensionResult.rows[0]?.has_vector) {
        throw new Error('pgvector extension is not installed');
      }

      client.release();

      // Set up connection error handling
      this.pool.on('error', (err) => {
        logger.error('Unexpected error on idle client', err);
      });

      this.isConnected = true;
      logger.info('VectorDatabase: Connected to PostgreSQL with pgvector support', {
        host: postgresConfig.host,
        port: postgresConfig.port,
        database: postgresConfig.database,
        maxConnections: postgresConfig.maxConnections,
      });

    } catch (error) {
      logger.error('VectorDatabase: Failed to connect to PostgreSQL', error);
      throw new Error(`Database connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Disconnect from the database and close all connections
   */
  async disconnect(): Promise<void> {
    if (!this.isConnected || !this.pool) {
      logger.warn('VectorDatabase: Not connected or pool not initialized');
      return;
    }

    try {
      await this.pool.end();
      this.pool = null;
      this.isConnected = false;
      logger.info('VectorDatabase: Disconnected from PostgreSQL');
    } catch (error) {
      logger.error('VectorDatabase: Error during disconnection', error);
      throw error;
    }
  }

  /**
   * Check if the database is connected
   */
  getConnectionStatus(): boolean {
    return this.isConnected;
  }

  /**
   * Get a client from the connection pool
   * This method provides access to the raw PostgreSQL client for custom queries
   */
  async getClient(): Promise<pg.PoolClient> {
    if (!this.pool) {
      throw new Error('Database not connected. Call connect() first.');
    }
    
    try {
      const client = await this.pool.connect();
      return client;
    } catch (error) {
      logger.error('VectorDatabase: Failed to get client from pool', error);
      throw error;
    }
  }

  /**
   * Execute a query with automatic connection management
   * This is the preferred method for executing queries as it handles connection lifecycle
   */
  async query<T = any>(text: string, params?: any[]): Promise<pg.QueryResult<T>> {
    if (!this.pool) {
      throw new Error('Database not connected. Call connect() first.');
    }

    const start = Date.now();
    let client: pg.PoolClient | null = null;
    
    try {
      client = await this.pool.connect();
      const result = await client.query<T>(text, params);
      const duration = Date.now() - start;
      
      logger.debug('VectorDatabase: Query executed', {
        text: text.substring(0, 100) + (text.length > 100 ? '...' : ''),
        params: params?.slice(0, 5), // Log first 5 params only
        duration: `${duration}ms`,
        rows: result.rowCount,
      });

      return result;
    } catch (error) {
      const duration = Date.now() - start;
      logger.error('VectorDatabase: Query failed', {
        text: text.substring(0, 100) + (text.length > 100 ? '...' : ''),
        params: params?.slice(0, 5),
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    } finally {
      if (client) {
        client.release();
      }
    }
  }

  /**
   * Execute a transaction with automatic rollback on error
   */
  async transaction<T>(
    callback: (client: pg.PoolClient) => Promise<T>
  ): Promise<T> {
    if (!this.pool) {
      throw new Error('Database not connected. Call connect() first.');
    }

    const client = await this.pool.connect();
    
    try {
      await client.query('BEGIN');
      logger.debug('VectorDatabase: Transaction started');
      
      const result = await callback(client);
      
      await client.query('COMMIT');
      logger.debug('VectorDatabase: Transaction committed');
      
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('VectorDatabase: Transaction rolled back', error);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Perform database health check
   */
  async healthCheck(): Promise<{ healthy: boolean; details?: string }> {
    try {
      if (!this.isConnected) {
        return { healthy: false, details: 'Not connected to database' };
      }

      // Test basic query
      const result = await this.query('SELECT NOW() as current_time');
      
      // Test pgvector functionality
      await this.query('SELECT vector_dims(ARRAY[1,2,3]::vector) as dims');
      
      return { 
        healthy: true, 
        details: `Connected at ${result.rows[0]?.current_time}` 
      };
    } catch (error) {
      return { 
        healthy: false, 
        details: error instanceof Error ? error.message : 'Unknown error' 
      };
    }
  }

  /**
   * Execute raw SQL query (for migrations and administrative tasks)
   */
  async rawQuery(sql: string): Promise<void> {
    await this.query(sql);
  }
}

// Export singleton database instance
export const vectorDb = new VectorDatabase();