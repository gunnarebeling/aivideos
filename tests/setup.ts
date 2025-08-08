import fs from 'fs/promises';
import path from 'path';
import dotenv from 'dotenv';
import { TestVideoGenerator } from './utils/test-video-generator.js';

// Load test environment variables
dotenv.config({ path: '.env.test' });

// Setup test environment
beforeAll(async () => {
  // Create test directories
  const testDirs = [
    'tests/fixtures',
    'tests/fixtures/videos',
    'tests/fixtures/output',
    'data/input-videos',
    'data/output-videos',
    'tmp'
  ];

  for (const dir of testDirs) {
    try {
      await fs.mkdir(dir, { recursive: true });
    } catch (error) {
      // Directory already exists, ignore
    }
  }

  // Generate test videos for all tests
  try {
    await TestVideoGenerator.generateTestVideoSuite();
    // Generate special very short video for edge case tests
    await TestVideoGenerator.generateTestVideo('very_short.mp4', 1, 320, 240);
    console.log('✅ Test videos generated successfully');
  } catch (error) {
    console.error('❌ Failed to generate test videos:', error);
    throw error;
  }
}, 120000); // Increase timeout for video generation

// Cleanup after tests
afterAll(async () => {
  // Only clean up test output files (generated chunks, thumbnails, etc.)
  // Leave source test videos intact for other test files
  try {
    const outputDir = 'tests/fixtures/output';
    const stats = await fs.stat(outputDir);
    if (stats.isDirectory()) {
      // Recursively clean output directory but preserve .gitkeep
      await cleanDirectory(outputDir);
    }
  } catch (error) {
    // Ignore cleanup errors
  }
});

async function cleanDirectory(dirPath: string): Promise<void> {
  try {
    const items = await fs.readdir(dirPath, { withFileTypes: true });
    
    for (const item of items) {
      const itemPath = path.join(dirPath, item.name);
      
      if (item.name === '.gitkeep') {
        continue; // Preserve .gitkeep files
      }
      
      if (item.isDirectory()) {
        await cleanDirectory(itemPath);
        await fs.rmdir(itemPath);
      } else {
        await fs.unlink(itemPath);
      }
    }
  } catch (error) {
    // Ignore individual cleanup errors
  }
}