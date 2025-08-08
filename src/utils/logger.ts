import winston from 'winston';
import { config } from '../config/index.js';

// Create Winston logger instance
const logger = winston.createLogger({
  level: config.logging.level,
  format: config.logging.format === 'json' 
    ? winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      )
    : winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.errors({ stack: true }),
        winston.format.printf(({ timestamp, level, message, stack }) => {
          return `${timestamp} [${level.toUpperCase()}]: ${message}${stack ? '\n' + stack : ''}`;
        })
      ),
  transports: []
});

// Add console transport if enabled
if (config.logging.enableConsole) {
  logger.add(new winston.transports.Console({
    format: config.logging.format === 'json' 
      ? winston.format.json()
      : winston.format.combine(
          winston.format.colorize(),
          winston.format.simple()
        )
  }));
}

// Add file transport if enabled
if (config.logging.enableFile && config.logging.logFile) {
  logger.add(new winston.transports.File({
    filename: config.logging.logFile,
    maxsize: 5242880, // 5MB
    maxFiles: 5
  }));
}

export { logger };

// Convenience export for direct import
export default logger;