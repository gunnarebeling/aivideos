-- AI Videos Database Initialization Script
-- This script sets up the PostgreSQL database with pgvector extension for storing video embeddings

-- Enable the pgvector extension for vector operations
CREATE EXTENSION IF NOT EXISTS vector;

-- Create a custom enum for video processing status
CREATE TYPE video_status AS ENUM ('pending', 'processing', 'completed', 'failed');

-- Create videos table to store video metadata
CREATE TABLE IF NOT EXISTS videos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    filename VARCHAR(255) NOT NULL UNIQUE,
    original_path TEXT NOT NULL,
    file_size BIGINT NOT NULL,
    duration REAL NOT NULL, -- duration in seconds
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    fps REAL NOT NULL,
    codec VARCHAR(50),
    format VARCHAR(50),
    bitrate BIGINT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    processing_status video_status DEFAULT 'pending',
    error_message TEXT,
    metadata JSONB -- Additional metadata extracted from video
);

-- Create video chunks table for storing chunked video segments
CREATE TABLE IF NOT EXISTS video_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    start_time REAL NOT NULL, -- start time in seconds
    end_time REAL NOT NULL,   -- end time in seconds
    duration REAL NOT NULL,
    chunk_path TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(video_id, chunk_index)
);

-- Create embeddings table for storing vector embeddings
-- Using 1536 dimensions for OpenAI text-embedding-3-small
CREATE TABLE IF NOT EXISTS video_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id UUID REFERENCES videos(id) ON DELETE CASCADE,
    chunk_id UUID REFERENCES video_chunks(id) ON DELETE CASCADE,
    embedding_type VARCHAR(50) NOT NULL, -- 'visual', 'audio', 'transcript', 'combined'
    embedding vector(1536) NOT NULL, -- pgvector column with 1536 dimensions
    content_text TEXT, -- Associated text content (transcription, description, etc.)
    confidence_score REAL, -- Confidence score for the embedding
    model_name VARCHAR(100) NOT NULL, -- Model used to generate embedding
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    metadata JSONB -- Additional metadata for the embedding
);

-- Create semantic search queries table to cache common searches
CREATE TABLE IF NOT EXISTS search_queries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    query_text TEXT NOT NULL,
    query_embedding vector(1536) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    last_used_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    usage_count INTEGER DEFAULT 1,
    UNIQUE(query_text)
);

-- Create search results cache table
CREATE TABLE IF NOT EXISTS search_cache (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    query_id UUID NOT NULL REFERENCES search_queries(id) ON DELETE CASCADE,
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    similarity_score REAL NOT NULL,
    rank_position INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() + INTERVAL '1 hour'
);

-- Create indexes for better performance

-- Video table indexes
CREATE INDEX IF NOT EXISTS idx_videos_filename ON videos(filename);
CREATE INDEX IF NOT EXISTS idx_videos_status ON videos(processing_status);
CREATE INDEX IF NOT EXISTS idx_videos_created_at ON videos(created_at);
CREATE INDEX IF NOT EXISTS idx_videos_duration ON videos(duration);

-- Video chunks indexes
CREATE INDEX IF NOT EXISTS idx_video_chunks_video_id ON video_chunks(video_id);
CREATE INDEX IF NOT EXISTS idx_video_chunks_times ON video_chunks(start_time, end_time);

-- Embedding table indexes
CREATE INDEX IF NOT EXISTS idx_embeddings_video_id ON video_embeddings(video_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_chunk_id ON video_embeddings(chunk_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_type ON video_embeddings(embedding_type);
CREATE INDEX IF NOT EXISTS idx_embeddings_model ON video_embeddings(model_name);

-- Vector similarity index for fast cosine similarity searches
CREATE INDEX IF NOT EXISTS idx_embeddings_vector_cosine 
ON video_embeddings USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Vector similarity index for L2 distance searches
CREATE INDEX IF NOT EXISTS idx_embeddings_vector_l2 
ON video_embeddings USING ivfflat (embedding vector_l2_ops) WITH (lists = 100);

-- Search queries indexes
CREATE INDEX IF NOT EXISTS idx_search_queries_text ON search_queries(query_text);
CREATE INDEX IF NOT EXISTS idx_search_queries_last_used ON search_queries(last_used_at);
CREATE INDEX IF NOT EXISTS idx_search_queries_vector_cosine 
ON search_queries USING ivfflat (query_embedding vector_cosine_ops) WITH (lists = 50);

-- Search cache indexes
CREATE INDEX IF NOT EXISTS idx_search_cache_query_id ON search_cache(query_id);
CREATE INDEX IF NOT EXISTS idx_search_cache_similarity ON search_cache(similarity_score DESC);
CREATE INDEX IF NOT EXISTS idx_search_cache_expires_at ON search_cache(expires_at);

-- Create trigger function to update the updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers to automatically update timestamps
CREATE TRIGGER update_videos_updated_at 
BEFORE UPDATE ON videos 
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Create function for semantic search with optional filtering
CREATE OR REPLACE FUNCTION search_similar_embeddings(
    query_embedding vector(1536),
    similarity_threshold REAL DEFAULT 0.7,
    max_results INTEGER DEFAULT 10,
    embedding_type_filter VARCHAR(50) DEFAULT NULL,
    video_duration_min REAL DEFAULT NULL,
    video_duration_max REAL DEFAULT NULL
)
RETURNS TABLE (
    video_id UUID,
    chunk_id UUID,
    similarity_score REAL,
    embedding_type VARCHAR(50),
    content_text TEXT,
    video_filename VARCHAR(255),
    video_duration REAL,
    chunk_start_time REAL,
    chunk_end_time REAL
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        ve.video_id,
        ve.chunk_id,
        1 - (ve.embedding <=> query_embedding) AS similarity_score,
        ve.embedding_type,
        ve.content_text,
        v.filename,
        v.duration,
        COALESCE(vc.start_time, 0.0) AS chunk_start_time,
        COALESCE(vc.end_time, v.duration) AS chunk_end_time
    FROM video_embeddings ve
    JOIN videos v ON ve.video_id = v.id
    LEFT JOIN video_chunks vc ON ve.chunk_id = vc.id
    WHERE 
        (1 - (ve.embedding <=> query_embedding)) >= similarity_threshold
        AND (embedding_type_filter IS NULL OR ve.embedding_type = embedding_type_filter)
        AND (video_duration_min IS NULL OR v.duration >= video_duration_min)
        AND (video_duration_max IS NULL OR v.duration <= video_duration_max)
        AND v.processing_status = 'completed'
    ORDER BY ve.embedding <=> query_embedding
    LIMIT max_results;
END;
$$ LANGUAGE plpgsql;

-- Create function to clean up expired cache entries
CREATE OR REPLACE FUNCTION cleanup_expired_cache()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM search_cache WHERE expires_at < NOW();
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- Create a view for easy access to video statistics
CREATE VIEW video_stats AS
SELECT 
    COUNT(*) as total_videos,
    COUNT(*) FILTER (WHERE processing_status = 'completed') as completed_videos,
    COUNT(*) FILTER (WHERE processing_status = 'processing') as processing_videos,
    COUNT(*) FILTER (WHERE processing_status = 'failed') as failed_videos,
    COUNT(*) FILTER (WHERE processing_status = 'pending') as pending_videos,
    AVG(duration) as avg_duration,
    SUM(file_size) as total_file_size,
    COUNT(DISTINCT DATE(created_at)) as days_with_uploads
FROM videos;

-- Create a view for embedding statistics
CREATE VIEW embedding_stats AS
SELECT 
    embedding_type,
    COUNT(*) as count,
    COUNT(DISTINCT video_id) as unique_videos,
    AVG(confidence_score) as avg_confidence,
    model_name
FROM video_embeddings 
GROUP BY embedding_type, model_name;

-- Grant appropriate permissions
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO aivideos_user;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO aivideos_user;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO aivideos_user;

-- Insert some initial configuration data if needed
INSERT INTO search_queries (query_text, query_embedding) VALUES 
('initialization_placeholder', ARRAY[0.0]::vector(1536))
ON CONFLICT (query_text) DO NOTHING;

-- Log successful initialization
DO $$
BEGIN
    RAISE NOTICE 'AI Videos database initialized successfully with pgvector extension';
    RAISE NOTICE 'Created tables: videos, video_chunks, video_embeddings, search_queries, search_cache';
    RAISE NOTICE 'Created indexes for optimal vector similarity search performance';
    RAISE NOTICE 'Created utility functions: search_similar_embeddings, cleanup_expired_cache';
END $$;