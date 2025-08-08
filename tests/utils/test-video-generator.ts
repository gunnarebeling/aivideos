import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';
import path from 'path';
import fs from 'fs/promises';

// Configure FFmpeg
ffmpeg.setFfmpegPath(ffmpegStatic!);

export class TestVideoGenerator {
  private static readonly TEST_VIDEOS_DIR = 'tests/fixtures/videos';

  /**
   * Generate a simple test video using FFmpeg
   */
  static async generateTestVideo(
    filename: string,
    duration: number = 5,
    width: number = 640,
    height: number = 480
  ): Promise<string> {
    const outputPath = path.join(this.TEST_VIDEOS_DIR, filename);

    // Check if test video already exists
    try {
      await fs.access(outputPath);
      return outputPath; // Return existing video
    } catch {
      // Video doesn't exist, create it
    }

    return new Promise((resolve, reject) => {
      ffmpeg()
        // Generate a test pattern video
        .input('testsrc2=duration=' + duration + ':size=' + width + 'x' + height + ':rate=30')
        .inputFormat('lavfi')
        // Add a test audio tone
        .input('sine=frequency=1000:duration=' + duration)
        .inputFormat('lavfi')
        // Set video codec
        .videoCodec('libx264')
        .videoBitrate('1000k')
        // Set audio codec  
        .audioCodec('aac')
        .audioBitrate('128k')
        // Set format
        .format('mp4')
        .output(outputPath)
        .on('start', (commandLine) => {
          console.log('Generating test video:', commandLine);
        })
        .on('end', () => {
          console.log('Test video generated:', outputPath);
          resolve(outputPath);
        })
        .on('error', (error) => {
          console.error('Failed to generate test video:', error);
          reject(error);
        })
        .run();
    });
  }

  /**
   * Generate multiple test videos with different characteristics
   */
  static async generateTestVideoSuite(): Promise<{
    short: string;
    medium: string;
    long: string;
    highRes: string;
    different: string;
  }> {
    const [short, medium, long, highRes, different] = await Promise.all([
      this.generateTestVideo('test_short_5s.mp4', 5, 640, 480),
      this.generateTestVideo('test_medium_15s.mp4', 15, 1280, 720),
      this.generateTestVideo('test_long_30s.mp4', 30, 640, 480),
      this.generateTestVideo('test_highres.mp4', 10, 1920, 1080),
      this.generateTestVideo('test_different.mp4', 8, 854, 480)
    ]);

    return { short, medium, long, highRes, different };
  }

  /**
   * Create an invalid video file for testing error handling
   */
  static async createInvalidVideoFile(filename: string): Promise<string> {
    const outputPath = path.join(this.TEST_VIDEOS_DIR, filename);
    
    // Create a file with video extension but invalid content
    await fs.writeFile(outputPath, 'This is not a video file!');
    
    return outputPath;
  }

  /**
   * Create a large dummy file for size testing
   */
  static async createLargeFile(filename: string, sizeMB: number): Promise<string> {
    const outputPath = path.join(this.TEST_VIDEOS_DIR, filename);
    
    // Create a file with specified size (filled with zeros)
    const buffer = Buffer.alloc(sizeMB * 1024 * 1024, 0);
    await fs.writeFile(outputPath, buffer);
    
    return outputPath;
  }

  /**
   * Clean up all generated test videos
   */
  static async cleanup(): Promise<void> {
    try {
      const files = await fs.readdir(this.TEST_VIDEOS_DIR);
      
      for (const file of files) {
        if (file !== '.gitkeep') {
          await fs.unlink(path.join(this.TEST_VIDEOS_DIR, file));
        }
      }
      
      console.log('Test video cleanup completed');
    } catch (error) {
      console.warn('Test video cleanup failed:', error);
    }
  }
}