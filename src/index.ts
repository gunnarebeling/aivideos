import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { config, validateConfig } from './config/index.js';
import { logger, handleError } from './utils/index.js';

// Validate configuration at startup
try {
  validateConfig(config);
  logger.info('Configuration validated successfully', { 
    env: config.env,
    features: config.features 
  });
} catch (error) {
  logger.error('Configuration validation failed', { error: (error as Error).message });
  process.exit(1);
}

const app = express();

// Security and parsing middleware
app.use(helmet());
app.use(cors({
  origin: config.server.corsOrigins,
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));

// Logging middleware
app.use(morgan('combined', {
  stream: {
    write: (message: string) => logger.info(message.trim())
  }
}));

// Health check endpoint
app.get('/health', (_req, res) => {
  res.json({ 
    status: 'ok', 
    message: 'AI Video Generation API is running',
    timestamp: new Date().toISOString(),
    env: config.env,
    features: config.features
  });
});

// Global error handler
app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  handleError(error);
  res.status(500).json({
    error: 'Internal server error',
    message: config.env === 'development' ? error.message : 'Something went wrong'
  });
});

// Start server
app.listen(config.server.port, config.server.host, () => {
  logger.info('AI Video API server started', {
    port: config.server.port,
    host: config.server.host,
    env: config.env
  });
});

export default app;