// Video processing types and interfaces

export interface VideoMetadata {
  filename: string;
  filepath: string;
  size: number; // file size in bytes
  duration: number; // duration in seconds
  width: number;
  height: number;
  framerate: number;
  bitrate: number;
  format: string;
  codec: {
    video: string;
    audio?: string;
  };
  streams: StreamInfo[];
  thumbnailPath?: string;
}

export interface StreamInfo {
  index: number;
  type: 'video' | 'audio' | 'subtitle' | 'data';
  codec: string;
  duration?: number;
  bitrate?: number;
  language?: string;
  // Video-specific properties
  width?: number;
  height?: number;
  framerate?: number;
  pixelFormat?: string;
  // Audio-specific properties
  sampleRate?: number;
  channels?: number;
}

export interface VideoChunk {
  id: string;
  originalVideoId: string;
  startTime: number; // seconds
  endTime: number; // seconds
  duration: number; // seconds
  filepath: string;
  metadata: Partial<VideoMetadata>;
}

export interface VideoProcessingOptions {
  outputFormat?: string;
  quality?: 'low' | 'medium' | 'high';
  maxWidth?: number;
  maxHeight?: number;
  chunkDuration?: number;
  extractThumbnail?: boolean;
  thumbnailTime?: number; // seconds
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  metadata?: Partial<VideoMetadata>;
}