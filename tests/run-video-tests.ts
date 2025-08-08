#!/usr/bin/env tsx

/**
 * Video Processing Test Runner
 * 
 * This script provides a convenient way to run video processing tests
 * with proper setup and cleanup.
 */

import { TestVideoGenerator } from './utils/test-video-generator.js';

async function setupTests() {
  console.log('🎬 Setting up video processing tests...');
  
  try {
    // Generate test video suite
    console.log('📹 Generating test videos...');
    const testVideos = await TestVideoGenerator.generateTestVideoSuite();
    
    console.log('✅ Test videos generated:');
    console.log(`  - Short (5s): ${testVideos.short}`);
    console.log(`  - Medium (15s): ${testVideos.medium}`);
    console.log(`  - Long (30s): ${testVideos.long}`);
    console.log(`  - High-res: ${testVideos.highRes}`);
    console.log(`  - Different: ${testVideos.different}`);
    
    console.log('\n🧪 Test videos ready! Run tests with:');
    console.log('  npm test                    # Run all tests');
    console.log('  npm run test:video         # Run only video processing tests');
    console.log('  npm run test:ui            # Run tests with UI');
    console.log('  npm run test:validation    # Run validation tests only');
    console.log('  npm run test:metadata      # Run metadata tests only');
    console.log('  npm run test:conversion    # Run conversion tests only');
    console.log('  npm run test:chunking      # Run chunking tests only');
    console.log('  npm run test:integration   # Run integration tests only');
    
  } catch (error) {
    console.error('❌ Failed to setup test videos:', error);
    process.exit(1);
  }
}

async function cleanupTests() {
  console.log('🧹 Cleaning up test videos...');
  try {
    await TestVideoGenerator.cleanup();
    console.log('✅ Cleanup completed');
  } catch (error) {
    console.error('⚠️ Cleanup failed:', error);
  }
}

// Command line interface
const command = process.argv[2];

switch (command) {
  case 'setup':
    setupTests();
    break;
  case 'cleanup':
    cleanupTests();
    break;
  case 'help':
    console.log('Video Processing Test Runner');
    console.log('');
    console.log('Commands:');
    console.log('  setup    - Generate test videos');
    console.log('  cleanup  - Remove test videos');
    console.log('  help     - Show this help');
    break;
  default:
    console.log('Usage: tsx tests/run-video-tests.ts <setup|cleanup|help>');
    break;
}