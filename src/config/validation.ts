import { EnvSchema } from './types.js';

export class ConfigValidationError extends Error {
  constructor(public missingKeys: string[]) {
    const message = `Missing required environment variables: ${missingKeys.join(', ')}`;
    super(message);
    this.name = 'ConfigValidationError';
  }
}

export function validateEnv(env: NodeJS.ProcessEnv): EnvSchema {
  const errors: string[] = [];
  
  // Check required environment variables
  const requiredKeys: (keyof EnvSchema)[] = [
    'VECTOR_DB_PROVIDER',
    'VECTOR_DB_URL',
    'OPENAI_API_KEY',
  ];
  
  for (const key of requiredKeys) {
    if (!env[key]) {
      errors.push(key);
    }
  }
  
  // Validate vector DB provider value
  if (env.VECTOR_DB_PROVIDER && 
      !['pinecone', 'weaviate', 'chroma', 'postgresql'].includes(env.VECTOR_DB_PROVIDER)) {
    errors.push('VECTOR_DB_PROVIDER must be one of: pinecone, weaviate, chroma, postgresql');
  }
  
  // Validate PORT is numeric
  if (env.PORT && isNaN(parseInt(env.PORT))) {
    errors.push('PORT must be a valid number');
  }
  
  // Basic OpenAI API key format check
  if (env.OPENAI_API_KEY && !env.OPENAI_API_KEY.startsWith('sk-')) {
    errors.push('OPENAI_API_KEY appears to be invalid (should start with sk-)');
  }
  
  if (errors.length > 0) {
    throw new ConfigValidationError(errors);
  }
  
  return env as unknown as EnvSchema;
}

export function validateConfig(config: any): void {
  const errors: string[] = [];
  
  // Validate server configuration
  if (!config.server?.port || config.server.port < 1 || config.server.port > 65535) {
    errors.push('Server port must be between 1 and 65535');
  }
  
  // Validate storage paths
  if (!config.storage?.inputVideosPath) {
    errors.push('Input videos path must be configured');
  }
  
  if (!config.storage?.outputVideosPath) {
    errors.push('Output videos path must be configured');
  }
  
  // Conditional validation for vector database
  if (config.features?.enableVectorDb) {
    if (!config.vectorDb?.url) {
      errors.push('Vector database URL is required when vector DB is enabled');
    }
    
    if (!config.vectorDb?.indexName) {
      errors.push('Vector database index name is required');
    }
  }
  
  // Conditional validation for AI services
  if (config.features?.enableAIGeneration) {
    if (!config.openai?.apiKey) {
      errors.push('OpenAI API key is required when AI generation is enabled');
    }
  }
  
  if (errors.length > 0) {
    throw new Error(`Configuration validation failed: ${errors.join(', ')}`);
  }
}

// Environment detection helpers
export function isDevelopment(): boolean {
  return process.env.NODE_ENV === 'development';
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function isTest(): boolean {
  return process.env.NODE_ENV === 'test';
}