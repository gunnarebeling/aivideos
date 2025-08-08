import dotenv from 'dotenv';
import path from 'path';
import { AppConfig, EnvSchema } from './types.js';
import { validateEnv } from './validation.js';

// Load environment variables
dotenv.config();

/**
 * Load and validate application configuration
 */
export function loadConfig(): AppConfig {
  // Validate required environment variables
  const env = validateEnv(process.env);
  
  // Determine environment
  const nodeEnv = env.NODE_ENV || 'development';
  const isDevelopment = nodeEnv === 'development';
  const isProduction = nodeEnv === 'production';
  
  // Base paths
  const rootDir = process.cwd();
  const dataDir = path.join(rootDir, 'data');
  
  const config: AppConfig = {
    // Environment
    env: nodeEnv as 'development' | 'test' | 'production',
    
    // Server configuration
    server: {
      port: parseInt(env.PORT) || 3000,
      host: env.HOST || '0.0.0.0',
      corsOrigins: isDevelopment 
        ? ['http://localhost:3000', 'http://localhost:5173'] 
        : [],
      rateLimitWindowMs: 15 * 60 * 1000, // 15 minutes
      rateLimitMax: isProduction ? 100 : 1000, // requests per window
    },
    
    // Vector database configuration
    vectorDb: {
      provider: env.VECTOR_DB_PROVIDER as 'pinecone' | 'weaviate' | 'chroma',
      url: env.VECTOR_DB_URL,
      apiKey: env.VECTOR_DB_API_KEY,
      indexName: env.VECTOR_DB_INDEX_NAME || 'ai-videos',
      dimensions: 1536, // OpenAI embedding dimensions
    },
    
    // AI services configuration
    openai: {
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL || 'gpt-4-turbo-preview',
      maxTokens: 4000,
    },
    
    videoServices: {
      runwayml: env.RUNWAYML_API_KEY ? {
        apiKey: env.RUNWAYML_API_KEY,
        baseUrl: 'https://api.runwayml.com/v1',
      } : undefined,
      
      pikaLabs: env.PIKA_LABS_API_KEY ? {
        apiKey: env.PIKA_LABS_API_KEY,
        baseUrl: 'https://api.pikalabs.com/v1',
      } : undefined,
    },
    
    // Video processing configuration
    processing: {
      maxFileSize: 500, // 500MB
      supportedFormats: ['mp4', 'avi', 'mov', 'webm', 'mkv'],
      chunkDuration: 30, // 30 seconds
      outputFormat: 'mp4',
      tempDirectory: path.join(rootDir, 'tmp'),
    },
    
    // Storage configuration
    storage: {
      inputVideosPath: env.INPUT_VIDEOS_PATH || path.join(dataDir, 'input-videos'),
      outputVideosPath: env.OUTPUT_VIDEOS_PATH || path.join(dataDir, 'output-videos'),
      embeddingsPath: env.EMBEDDINGS_PATH || path.join(dataDir, 'embeddings'),
      maxStorageSize: 10, // 10GB
    },
    
    // Logging configuration
    logging: {
      level: isDevelopment ? 'debug' : isProduction ? 'info' : 'debug',
      format: isProduction ? 'json' : 'simple',
      enableConsole: true,
      enableFile: isProduction,
      logFile: isProduction ? path.join(rootDir, 'logs', 'app.log') : undefined,
    },
    
    // Feature flags
    features: {
      enableVectorDb: !!env.VECTOR_DB_URL,
      enableVideoProcessing: true,
      enableAIGeneration: !!env.OPENAI_API_KEY,
      enableMetrics: isProduction,
    },
  };
  
  return config;
}

// Export singleton config instance
export const config = loadConfig();

// Export individual config sections for convenience
export const {
  server: serverConfig,
  vectorDb: vectorDbConfig,
  openai: openaiConfig,
  videoServices: videoServicesConfig,
  processing: processingConfig,
  storage: storageConfig,
  logging: loggingConfig,
  features: featuresConfig,
} = config;