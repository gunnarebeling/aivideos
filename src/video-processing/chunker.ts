import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';
import { VideoChunk, VideoMetadata } from './types.js';
import { VideoProcessingError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';
import { metadataExtractor } from './metadata.js';

export class VideoChunker {
  private readonly tempDirectory = config.processing.tempDirectory;
  private readonly defaultChunkDuration = config.processing.chunkDuration;

  async chunkVideo(
    inputPath: string,
    outputDirectory: string,
    chunkDuration: number = this.defaultChunkDuration,
    originalVideoId?: string
  ): Promise<VideoChunk[]> {
    try {
      logger.info('Starting video chunking', { inputPath, chunkDuration });

      // Extract metadata to get video duration
      const metadata = await metadataExtractor.extractMetadata(inputPath);
      
      // Calculate chunk segments
      const segments = this.calculateChunkSegments(metadata.duration, chunkDuration);
      
      // Ensure output directory exists
      await fs.mkdir(outputDirectory, { recursive: true });

      // Create chunks
      const chunks: VideoChunk[] = [];
      const basename = path.parse(metadata.filename).name;

      for (let i = 0; i < segments.length; i++) {
        const segment = segments[i];
        const chunkId = uuidv4();
        const chunkFilename = `${basename}_chunk_${i + 1}_${chunkId}.mp4`;
        const chunkPath = path.join(outputDirectory, chunkFilename);

        logger.debug('Creating chunk', { 
          chunkIndex: i + 1, 
          totalChunks: segments.length,
          startTime: segment.start,
          duration: segment.duration
        });

        await this.extractChunk(inputPath, chunkPath, segment.start, segment.duration);

        const chunk: VideoChunk = {
          id: chunkId,
          originalVideoId: originalVideoId || uuidv4(),
          startTime: segment.start,
          endTime: segment.start + segment.duration,
          duration: segment.duration,
          filepath: chunkPath,
          metadata: {
            filename: chunkFilename,
            filepath: chunkPath,
            duration: segment.duration,
            width: metadata.width,
            height: metadata.height,
            format: metadata.format,
            codec: metadata.codec
          }
        };

        chunks.push(chunk);
      }

      logger.info('Video chunking completed', { 
        inputPath, 
        totalChunks: chunks.length,
        totalDuration: metadata.duration
      });

      return chunks;

    } catch (error) {
      logger.error('Video chunking failed', { inputPath, chunkDuration, error });
      throw new VideoProcessingError(
        'Video chunking failed',
        { inputPath, chunkDuration, originalError: error }
      );
    }
  }

  async chunkByScenes(
    inputPath: string,
    outputDirectory: string,
    sensitivity: number = 0.3
  ): Promise<VideoChunk[]> {
    try {
      logger.info('Starting scene-based video chunking', { inputPath, sensitivity });

      // First, detect scene changes
      const sceneTimestamps = await this.detectSceneChanges(inputPath, sensitivity);
      
      // If no scenes detected, fall back to time-based chunking
      if (sceneTimestamps.length === 0) {
        logger.warn('No scene changes detected, falling back to time-based chunking');
        return this.chunkVideo(inputPath, outputDirectory);
      }

      const metadata = await metadataExtractor.extractMetadata(inputPath);
      const chunks: VideoChunk[] = [];
      const basename = path.parse(metadata.filename).name;

      // Ensure output directory exists
      await fs.mkdir(outputDirectory, { recursive: true });

      // Create chunks between scene changes
      for (let i = 0; i < sceneTimestamps.length; i++) {
        const startTime = i === 0 ? 0 : sceneTimestamps[i - 1];
        const endTime = sceneTimestamps[i];
        const duration = endTime - startTime;

        // Skip very short segments (less than 2 seconds)
        if (duration < 2) continue;

        const chunkId = uuidv4();
        const chunkFilename = `${basename}_scene_${i + 1}_${chunkId}.mp4`;
        const chunkPath = path.join(outputDirectory, chunkFilename);

        await this.extractChunk(inputPath, chunkPath, startTime, duration);

        const chunk: VideoChunk = {
          id: chunkId,
          originalVideoId: uuidv4(),
          startTime,
          endTime,
          duration,
          filepath: chunkPath,
          metadata: {
            filename: chunkFilename,
            filepath: chunkPath,
            duration,
            width: metadata.width,
            height: metadata.height,
            format: metadata.format,
            codec: metadata.codec
          }
        };

        chunks.push(chunk);
      }

      logger.info('Scene-based chunking completed', { 
        inputPath, 
        totalChunks: chunks.length 
      });

      return chunks;

    } catch (error) {
      logger.error('Scene-based chunking failed', { inputPath, error });
      throw new VideoProcessingError(
        'Scene-based chunking failed',
        { inputPath, originalError: error }
      );
    }
  }

  private calculateChunkSegments(
    totalDuration: number, 
    chunkDuration: number
  ): Array<{ start: number; duration: number }> {
    const segments: Array<{ start: number; duration: number }> = [];
    let currentTime = 0;

    while (currentTime < totalDuration) {
      const remainingTime = totalDuration - currentTime;
      const segmentDuration = Math.min(chunkDuration, remainingTime);

      segments.push({
        start: currentTime,
        duration: segmentDuration
      });

      currentTime += segmentDuration;
    }

    return segments;
  }

  private async extractChunk(
    inputPath: string,
    outputPath: string,
    startTime: number,
    duration: number
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      ffmpeg(inputPath)
        .seekInput(startTime)
        .duration(duration)
        .videoCodec('libx264')
        .audioCodec('aac')
        .format('mp4')
        .output(outputPath)
        .on('start', (commandLine) => {
          logger.debug('Chunk extraction started', { 
            startTime, 
            duration, 
            commandLine 
          });
        })
        .on('end', () => {
          logger.debug('Chunk extraction completed', { 
            outputPath, 
            startTime, 
            duration 
          });
          resolve();
        })
        .on('error', (error) => {
          logger.error('Chunk extraction failed', { 
            outputPath, 
            startTime, 
            duration, 
            error 
          });
          reject(error);
        })
        .run();
    });
  }

  private async detectSceneChanges(
    inputPath: string,
    sensitivity: number
  ): Promise<number[]> {
    return new Promise((resolve, reject) => {
      const sceneTimestamps: number[] = [];
      
      ffmpeg(inputPath)
        .videoFilters(`select='gt(scene,${sensitivity})',showinfo`)
        .format('null')
        .output('-')
        .on('stderr', (stderrLine) => {
          // Parse scene change timestamps from FFmpeg output
          const sceneMatch = stderrLine.match(/pts_time:(\d+\.?\d*)/);
          if (sceneMatch) {
            const timestamp = parseFloat(sceneMatch[1]);
            sceneTimestamps.push(timestamp);
          }
        })
        .on('end', () => {
          logger.debug('Scene detection completed', { 
            inputPath, 
            sceneCount: sceneTimestamps.length 
          });
          resolve(sceneTimestamps.sort((a, b) => a - b));
        })
        .on('error', (error) => {
          logger.error('Scene detection failed', { inputPath, error });
          reject(error);
        })
        .run();
    });
  }

  async mergeChunks(
    chunks: VideoChunk[],
    outputPath: string
  ): Promise<string> {
    try {
      logger.info('Starting chunk merging', { 
        chunkCount: chunks.length, 
        outputPath 
      });

      // Sort chunks by start time
      const sortedChunks = chunks.sort((a, b) => a.startTime - b.startTime);

      return new Promise((resolve, reject) => {
        let command = ffmpeg();

        // Add all input files
        sortedChunks.forEach(chunk => {
          command = command.input(chunk.filepath);
        });

        // Merge and output
        command
          .on('start', (commandLine) => {
            logger.debug('Chunk merging started', { commandLine });
          })
          .on('progress', (progress) => {
            logger.debug('Merging progress', { 
              percent: progress.percent 
            });
          })
          .on('end', () => {
            logger.info('Chunk merging completed', { outputPath });
            resolve(outputPath);
          })
          .on('error', (error) => {
            logger.error('Chunk merging failed', { outputPath, error });
            reject(new VideoProcessingError(
              'Failed to merge video chunks',
              { outputPath, chunkCount: chunks.length, originalError: error }
            ));
          })
          .mergeToFile(outputPath, '/');
      });

    } catch (error) {
      logger.error('Chunk merging setup failed', { outputPath, error });
      throw new VideoProcessingError(
        'Chunk merging setup failed',
        { outputPath, originalError: error }
      );
    }
  }

  async cleanupChunks(chunks: VideoChunk[]): Promise<void> {
    logger.info('Cleaning up temporary chunks', { chunkCount: chunks.length });

    const deletePromises = chunks.map(async (chunk) => {
      try {
        await fs.unlink(chunk.filepath);
        logger.debug('Chunk deleted', { filepath: chunk.filepath });
      } catch (error) {
        logger.warn('Failed to delete chunk', { 
          filepath: chunk.filepath, 
          error 
        });
      }
    });

    await Promise.allSettled(deletePromises);
  }
}

// Export singleton instance
export const videoChunker = new VideoChunker();