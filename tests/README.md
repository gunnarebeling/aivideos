# Video Processing Tests

This directory contains comprehensive tests for the Phase 2 Video Processing Pipeline.

## Test Structure

```
tests/
├── setup.ts                    # Global test setup and teardown
├── run-video-tests.ts          # Test runner script
├── utils/
│   └── test-video-generator.ts # Utility for generating test videos
├── fixtures/
│   ├── videos/                 # Generated test videos
│   └── output/                 # Test output files
└── video-processing/
    ├── validation.test.ts      # Video validation tests
    ├── metadata.test.ts        # Metadata extraction tests
    ├── converter.test.ts       # Video conversion tests
    ├── chunker.test.ts         # Video chunking tests
    └── integration.test.ts     # Full pipeline integration tests
```

## Quick Start

1. **Generate test videos:**
   ```bash
   npm run test:setup
   ```

2. **Run all video processing tests:**
   ```bash
   npm run test:video
   ```

3. **Clean up after testing:**
   ```bash
   npm run test:cleanup
   ```

## Available Test Commands

### Setup & Cleanup
- `npm run test:setup` - Generate test videos
- `npm run test:cleanup` - Remove test videos and output files

### Individual Test Suites
- `npm run test:validation` - Test video file validation
- `npm run test:metadata` - Test metadata extraction
- `npm run test:conversion` - Test video format conversion
- `npm run test:chunking` - Test video chunking/segmentation
- `npm run test:integration` - Test complete processing pipeline

### Test Runner Options
- `npm run test` - Run all tests (including non-video tests)
- `npm run test:ui` - Run tests with interactive UI
- `npm test -- --watch` - Run tests in watch mode

## Test Videos

The test suite generates synthetic videos with different characteristics:

- **test_short_5s.mp4** (640x480, 5 seconds) - Basic functionality testing
- **test_medium_15s.mp4** (1280x720, 15 seconds) - Standard processing tests  
- **test_long_30s.mp4** (640x480, 30 seconds) - Chunking and performance tests
- **test_highres.mp4** (1920x1080, 10 seconds) - High resolution processing
- **test_different.mp4** (854x480, 8 seconds) - Edge case dimensions

## What Each Test Suite Covers

### Validation Tests (`validation.test.ts`)
- File existence and accessibility
- Supported format validation
- File size limits
- Dimension validation (min/max, aspect ratios)
- Duration validation
- Error handling for invalid inputs

### Metadata Tests (`metadata.test.ts`)
- Complete metadata extraction (duration, dimensions, codecs)
- Stream analysis (video, audio, subtitle tracks)
- Frame rate parsing (including fractional rates)
- Thumbnail generation at different timestamps
- File type detection
- Error handling for corrupt files

### Conversion Tests (`converter.test.ts`)
- Multi-quality conversion (low/medium/high)
- Format conversion (MP4, WebM)
- Dimension scaling and constraints
- Video normalization
- Audio extraction
- Batch processing (generate optimized versions)
- Error handling and recovery

### Chunking Tests (`chunker.test.ts`)
- Time-based video segmentation
- Scene-based chunking (when applicable)
- Chunk metadata preservation
- Merge functionality (reassemble videos)
- Cleanup utilities
- Edge cases (short videos, uneven durations)

### Integration Tests (`integration.test.ts`)
- Complete processing pipeline
- Multi-quality workflow
- Concurrent processing
- Quality preservation through processing chain
- Error recovery and graceful degradation
- Performance edge cases

## Test Requirements

### System Dependencies
- **FFmpeg** - Automatically provided via ffmpeg-static
- **Node.js 18+** - For modern JavaScript features
- **Available disk space** - ~100MB for test videos and output

### Environment
Tests run in a Node.js environment with:
- 30-second timeout (video processing can be slow)
- Automatic cleanup of test outputs
- Isolated test fixtures directory

## Troubleshooting

### Tests Taking Too Long
Video processing is inherently slow. If tests timeout:
- Increase timeout in `vitest.config.ts`
- Run individual test suites instead of all at once
- Check system resources (CPU, disk space)

### FFmpeg Issues
If FFmpeg-related tests fail:
- Verify ffmpeg-static installed correctly: `npm ls ffmpeg-static`
- Check system architecture compatibility
- Try regenerating test videos: `npm run test:cleanup && npm run test:setup`

### File Permission Errors
On some systems, test file creation may fail:
- Ensure write permissions in project directory
- Check if antivirus is blocking file operations
- Run with elevated permissions if necessary

### Memory Issues
Large video processing may cause memory issues:
- Close other applications
- Run individual test suites instead of all tests
- Consider reducing test video sizes in `test-video-generator.ts`

## Adding New Tests

To add new video processing tests:

1. **Create test file** in `tests/video-processing/`
2. **Import required modules** from `src/video-processing/`
3. **Use TestVideoGenerator** for consistent test videos
4. **Follow existing patterns** for setup/teardown
5. **Add test command** to package.json if needed

Example test structure:
```typescript
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { YourVideoProcessor } from '../../src/video-processing/your-module.js';
import { TestVideoGenerator } from '../utils/test-video-generator.js';

describe('YourVideoProcessor', () => {
  let processor: YourVideoProcessor;
  let testVideos: Awaited<ReturnType<typeof TestVideoGenerator.generateTestVideoSuite>>;

  beforeAll(async () => {
    processor = new YourVideoProcessor();
    testVideos = await TestVideoGenerator.generateTestVideoSuite();
  });

  afterAll(async () => {
    await TestVideoGenerator.cleanup();
  });

  // Your tests here
});
```