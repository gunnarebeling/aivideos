import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs/promises';
import { VideoProcessingOptions, VideoMetadata } from './types.js';
import { VideoProcessingError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';

export class VideoConverter {
  private readonly tempDirectory = config.processing.tempDirectory;

  async convertVideo(
    inputPath: string,
    outputPath: string,
    options: VideoProcessingOptions = {}
  ): Promise<string> {
    try {
      logger.info('Starting video conversion', { inputPath, outputPath, options });

      // Ensure temp directory exists
      await this.ensureTempDirectory();

      // Set default options
      const conversionOptions = this.mergeDefaultOptions(options);

      // Perform conversion
      await this.performConversion(inputPath, outputPath, conversionOptions);

      logger.info('Video conversion completed successfully', { inputPath, outputPath });
      return outputPath;

    } catch (error) {
      logger.error('Video conversion failed', { inputPath, outputPath, error });
      throw new VideoProcessingError(
        'Video conversion failed',
        { inputPath, outputPath, options, originalError: error }
      );
    }
  }

  async normalizeVideo(
    inputPath: string,
    outputPath: string,
    targetFormat: string = 'mp4'
  ): Promise<string> {
    const options: VideoProcessingOptions = {
      outputFormat: targetFormat,
      quality: 'medium',
      maxWidth: 1920,
      maxHeight: 1080
    };

    return this.convertVideo(inputPath, outputPath, options);
  }

  async compressVideo(
    inputPath: string,
    outputPath: string,
    quality: 'low' | 'medium' | 'high' = 'medium'
  ): Promise<string> {
    const options: VideoProcessingOptions = {
      outputFormat: 'mp4',
      quality,
      maxWidth: quality === 'low' ? 854 : quality === 'medium' ? 1280 : 1920,
      maxHeight: quality === 'low' ? 480 : quality === 'medium' ? 720 : 1080
    };

    return this.convertVideo(inputPath, outputPath, options);
  }

  private async performConversion(
    inputPath: string,
    outputPath: string,
    options: Required<VideoProcessingOptions>
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let command = ffmpeg(inputPath);

      // Set video codec and quality
      command = this.applyVideoSettings(command, options);

      // Set audio settings based on format
      if (options.outputFormat === 'webm') {
        command = this.applyWebmAudioSettings(command);
      } else {
        command = this.applyAudioSettings(command);
      }

      // Set output format
      command = command.format(options.outputFormat);

      // Execute conversion
      command
        .output(outputPath)
        .on('start', (commandLine) => {
          logger.debug('FFmpeg conversion started', { commandLine });
        })
        .on('progress', (progress) => {
          logger.debug('Conversion progress', { 
            percent: progress.percent,
            currentTime: progress.timemark 
          });
        })
        .on('end', () => {
          logger.debug('Conversion completed', { inputPath, outputPath });
          resolve();
        })
        .on('error', (error) => {
          logger.error('FFmpeg conversion error', { error, inputPath, outputPath });
          reject(error);
        })
        .run();
    });
  }

  private applyVideoSettings(
    command: ffmpeg.FfmpegCommand,
    options: Required<VideoProcessingOptions>
  ): ffmpeg.FfmpegCommand {
    // Set video codec based on output format
    if (options.outputFormat === 'mp4') {
      command = command.videoCodec('libx264');
    } else if (options.outputFormat === 'webm') {
      // Use VP8 for faster encoding in tests
      command = command.videoCodec('libvpx');
    }

    // Set quality/bitrate
    const qualitySettings = this.getQualitySettings(options.quality);
    command = command.videoBitrate(qualitySettings.videoBitrate);

    // Set dimensions if specified
    if (options.maxWidth && options.maxHeight) {
      command = command.size(`${options.maxWidth}x${options.maxHeight}`);
    }

    // Additional quality settings
    if (options.outputFormat === 'mp4') {
      command = command
        .addOption('-preset', 'medium')
        .addOption('-crf', qualitySettings.crf.toString());
    }

    return command;
  }

  private applyAudioSettings(command: ffmpeg.FfmpegCommand): ffmpeg.FfmpegCommand {
    return command
      .audioCodec('aac')
      .audioBitrate('128k')
      .audioFrequency(44100)
      .audioChannels(2);
  }

  private applyWebmAudioSettings(command: ffmpeg.FfmpegCommand): ffmpeg.FfmpegCommand {
    return command
      .audioCodec('libopus')
      .audioBitrate('128k')
      .audioFrequency(48000)
      .audioChannels(2);
  }

  private getQualitySettings(quality: 'low' | 'medium' | 'high') {
    const settings = {
      low: { videoBitrate: '500k', crf: 28 },
      medium: { videoBitrate: '1000k', crf: 23 },
      high: { videoBitrate: '2000k', crf: 18 }
    };

    return settings[quality];
  }

  private mergeDefaultOptions(options: VideoProcessingOptions): Required<VideoProcessingOptions> {
    return {
      outputFormat: options.outputFormat || config.processing.outputFormat,
      quality: options.quality || 'medium',
      maxWidth: options.maxWidth || 1920,
      maxHeight: options.maxHeight || 1080,
      chunkDuration: options.chunkDuration || config.processing.chunkDuration,
      extractThumbnail: options.extractThumbnail ?? false,
      thumbnailTime: options.thumbnailTime || 1
    };
  }

  private async ensureTempDirectory(): Promise<void> {
    try {
      await fs.mkdir(this.tempDirectory, { recursive: true });
    } catch (error) {
      logger.error('Failed to create temp directory', { 
        tempDirectory: this.tempDirectory, 
        error 
      });
      throw new VideoProcessingError('Failed to create temporary directory');
    }
  }

  async generateOptimizedVersions(
    inputPath: string,
    outputDir: string,
    filename: string
  ): Promise<{ low: string; medium: string; high: string }> {
    const basename = path.parse(filename).name;
    
    const outputs = {
      low: path.join(outputDir, `${basename}_low.mp4`),
      medium: path.join(outputDir, `${basename}_medium.mp4`),
      high: path.join(outputDir, `${basename}_high.mp4`)
    };

    // Generate all three quality versions
    await Promise.all([
      this.compressVideo(inputPath, outputs.low, 'low'),
      this.compressVideo(inputPath, outputs.medium, 'medium'),
      this.compressVideo(inputPath, outputs.high, 'high')
    ]);

    return outputs;
  }

  async extractAudioTrack(videoPath: string, outputPath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .noVideo()
        .audioCodec('libmp3lame')
        .audioBitrate('192k')
        .format('mp3')
        .output(outputPath)
        .on('end', () => {
          logger.debug('Audio extraction completed', { videoPath, outputPath });
          resolve(outputPath);
        })
        .on('error', (error) => {
          logger.error('Audio extraction failed', { videoPath, outputPath, error });
          reject(new VideoProcessingError('Failed to extract audio track', {
            videoPath,
            outputPath,
            originalError: error
          }));
        })
        .run();
    });
  }
}

// Export singleton instance
export const videoConverter = new VideoConverter();