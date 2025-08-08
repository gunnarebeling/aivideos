# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview
AI video generation application that creates videos based on context from local video files or vector database embeddings. The application uses prompt engineering to generate well-crafted AI videos.

## Architecture

### Core Components
- **Video Processing Pipeline**: Handles video ingestion, analysis, and preprocessing
- **Vector Database Integration**: Embeds video content for semantic search and context retrieval
- **Prompt Engineering Engine**: Generates optimized prompts based on video context
- **AI Video Generation**: Interfaces with AI video generation services
- **Context Management**: Manages local video files and database embeddings

### Data Flow
1. Input videos → Processing/Analysis → Feature extraction
2. Features → Vector embeddings → Database storage
3. User prompt + Context retrieval → Prompt engineering
4. Engineered prompt → AI video generation → Output video

## Technology Stack Considerations
- **Video Processing**: FFmpeg, OpenCV for video analysis
- **Vector Database**: Pinecone, Weaviate, or Chroma for embeddings
- **AI Services**: Integration with video generation APIs (RunwayML, Pika Labs, etc.)
- **Embeddings**: OpenAI, Cohere, or local models for video content analysis
- **Backend**: Python/FastAPI or Node.js/Express for API services
- **Frontend**: Web interface for video upload, prompt input, and result viewing

## Key Directories Structure
```
/src
  /video-processing     # Video analysis and preprocessing
  /vector-db           # Database operations and embeddings
  /prompt-engine       # Prompt generation and optimization
  /ai-integration      # AI service connectors
  /api                 # REST API endpoints
  /frontend           # User interface
/data
  /input-videos       # Local video context files
  /output-videos      # Generated AI videos
  /embeddings         # Cached embeddings
/config              # Configuration files
/scripts             # Utility scripts for setup and maintenance
```

## Development Workflow
1. Place context videos in `/data/input-videos` directory
2. Run embedding pipeline to process and store video features
3. Use prompt engineering interface to generate videos
4. Monitor vector database for context retrieval efficiency
5. Iterate on prompt templates for better video generation

## Environment Variables
- `VECTOR_DB_URL`: Vector database connection string
- `AI_SERVICE_API_KEY`: API key for video generation service
- `OPENAI_API_KEY`: For embeddings and prompt engineering
- `VIDEO_STORAGE_PATH`: Path for input/output video storage

## Context Management
- Support for multiple video formats (MP4, AVI, MOV)
- Automatic video analysis for scene detection, object recognition
- Metadata extraction for enhanced context understanding
- Chunking strategy for long-form video content embeddings

## Task Tracking
Use the granular logging system for development tracking:

### Main Overview
- `TASK-LOG.md`: High-level phase status and project overview
- `logs/README.md`: Guide to the logging structure

### Granular Phase Logs
- `logs/PHASE[N]-[NAME].md`: Detailed task breakdown for each development phase
- Work from relevant phase log when focusing on specific development areas
- Update progress, issues, and technical decisions in appropriate logs

### Component Logs
- Create `logs/COMPONENT-[NAME].md` for complex features requiring detailed tracking

Always update logs when:
- Starting work on new tasks
- Completing tasks or milestones  
- Encountering issues or blockers
- Making technical decisions
- when you start working make sure you explain what you are doing each step of the way. When you make or edit a file explain each section of the edit why  you did it
- can you be more in depth about each section of the files you create. cause I dont usually use this stack and I would like to know more about the setup