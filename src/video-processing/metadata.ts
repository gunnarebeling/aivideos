import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import path from 'path';
import { VideoMetadata, StreamInfo } from './types.js';
import { VideoProcessingError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

// Configure FFmpeg to use static binaries
ffmpeg.setFfmpegPath(ffmpegStatic!);
ffmpeg.setFfprobePath(ffprobeStatic.path);

export class VideoMetadataExtractor {
  async extractMetadata(filepath: string): Promise<VideoMetadata> {
    try {
      logger.debug('Starting metadata extraction', { filepath });

      const metadata = await this.probeVideoFile(filepath);
      const processedMetadata = this.processFFmpegMetadata(filepath, metadata);

      logger.debug('Metadata extraction completed', {
        filepath,
        duration: processedMetadata.duration,
        format: processedMetadata.format
      });

      return processedMetadata;

    } catch (error) {
      logger.error('Metadata extraction failed', { filepath, error });
      throw new VideoProcessingError(
        'Failed to extract video metadata',
        { filepath, originalError: error }
      );
    }
  }

  private async probeVideoFile(filepath: string): Promise<ffmpeg.FfprobeData> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filepath, (error, metadata) => {
        if (error) {
          reject(error);
        } else {
          resolve(metadata);
        }
      });
    });
  }

  private processFFmpegMetadata(filepath: string, data: ffmpeg.FfprobeData): VideoMetadata {
    const format = data.format;
    const videoStream = data.streams.find(stream => stream.codec_type === 'video');
    const audioStream = data.streams.find(stream => stream.codec_type === 'audio');

    if (!format) {
      throw new VideoProcessingError('No format information found in video file');
    }

    if (!videoStream) {
      throw new VideoProcessingError('No video stream found in file');
    }

    // Extract basic video information
    const duration = parseFloat(String(format.duration || '0'));
    const size = parseInt(String(format.size || '0'));
    const bitrate = parseInt(String(format.bit_rate || '0'));

    // Extract video stream information
    const width = videoStream.width || 0;
    const height = videoStream.height || 0;
    const framerate = this.parseFrameRate(videoStream.r_frame_rate || videoStream.avg_frame_rate);

    // Process all streams
    const streams: StreamInfo[] = data.streams.map((stream, index) => ({
      index,
      type: this.mapStreamType(stream.codec_type),
      codec: stream.codec_name || 'unknown',
      duration: stream.duration ? parseFloat(stream.duration) : undefined,
      bitrate: stream.bit_rate ? parseInt(stream.bit_rate) : undefined,
      language: stream.tags?.language,
      // Video specific
      width: stream.width,
      height: stream.height,
      framerate: stream.codec_type === 'video' ? 
        this.parseFrameRate(stream.r_frame_rate || stream.avg_frame_rate) : undefined,
      pixelFormat: stream.pix_fmt,
      // Audio specific
      sampleRate: stream.sample_rate,
      channels: stream.channels
    }));

    return {
      filename: path.basename(filepath),
      filepath,
      size,
      duration,
      width,
      height,
      framerate,
      bitrate,
      format: format.format_name || 'unknown',
      codec: {
        video: videoStream.codec_name || 'unknown',
        audio: audioStream?.codec_name
      },
      streams
    };
  }

  private parseFrameRate(frameRateString?: string): number {
    if (!frameRateString) return 0;
    
    // Handle fractional frame rates like "30/1" or "30000/1001"
    if (frameRateString.includes('/')) {
      const [numerator, denominator] = frameRateString.split('/').map(Number);
      return denominator > 0 ? numerator / denominator : 0;
    }
    
    return parseFloat(frameRateString) || 0;
  }

  private mapStreamType(codecType?: string): StreamInfo['type'] {
    switch (codecType) {
      case 'video': return 'video';
      case 'audio': return 'audio';
      case 'subtitle': return 'subtitle';
      default: return 'data';
    }
  }

  async generateThumbnail(
    videoPath: string, 
    outputPath: string, 
    timeInSeconds: number = 1
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .seekInput(timeInSeconds)
        .frames(1)
        .size('320x240')
        .videoCodec('png')
        .output(outputPath)
        .on('end', () => {
          logger.debug('Thumbnail generated successfully', { videoPath, outputPath });
          resolve(outputPath);
        })
        .on('error', (error) => {
          logger.error('Thumbnail generation failed', { videoPath, outputPath, error });
          reject(new VideoProcessingError('Failed to generate thumbnail', { 
            videoPath, 
            outputPath, 
            originalError: error 
          }));
        })
        .run();
    });
  }

  async getVideoDuration(filepath: string): Promise<number> {
    try {
      const metadata = await this.probeVideoFile(filepath);
      return parseFloat(String(metadata.format?.duration || '0'));
    } catch (error) {
      logger.error('Failed to get video duration', { filepath, error });
      throw new VideoProcessingError('Failed to get video duration', { 
        filepath, 
        originalError: error 
      });
    }
  }

  async isVideoFile(filepath: string): Promise<boolean> {
    try {
      const metadata = await this.probeVideoFile(filepath);
      return metadata.streams.some(stream => stream.codec_type === 'video');
    } catch (error) {
      logger.debug('File is not a valid video', { filepath });
      return false;
    }
  }
}

// Export singleton instance
export const metadataExtractor = new VideoMetadataExtractor();