import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { DownloadVideoUseCase } from '../../application/use-cases/download-video.use-case';
import { GetVideoUseCase } from '../../application/use-cases/get-video.use-case';
import { ListVideosUseCase } from '../../application/use-cases/list-videos.use-case';
import { UploadedVideo, UploadVideosUseCase } from '../../application/use-cases/upload-videos.use-case';
import { loadConfig } from '../../config';
import { MAX_FILES_PER_UPLOAD, VideoDto } from '../../domain/video';
import { AuthenticatedRequest } from './authenticated-user';
import { JwtAuthGuard } from './jwt-auth.guard';
import { buildUploadOptions, decodeOriginalName, removeTempFiles } from './upload.options';

const uploadConfig = loadConfig();

@Controller('videos')
@UseGuards(JwtAuthGuard)
export class VideosController {
  constructor(
    private readonly uploadVideos: UploadVideosUseCase,
    private readonly listVideos: ListVideosUseCase,
    private readonly getVideo: GetVideoUseCase,
    private readonly downloadVideo: DownloadVideoUseCase,
  ) {}

  @Post()
  @HttpCode(202)
  @UseInterceptors(
    FilesInterceptor('videos', MAX_FILES_PER_UPLOAD, buildUploadOptions(uploadConfig.uploadDir, uploadConfig.maxUploadMb)),
  )
  async upload(
    @Req() request: AuthenticatedRequest,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
  ): Promise<{ videos: UploadedVideo[] }> {
    const received = files ?? [];
    try {
      const videos = await this.uploadVideos.execute(
        { id: request.user.id, email: request.user.email },
        received.map((file) => ({ path: file.path, originalName: decodeOriginalName(file.originalname) })),
      );
      return { videos };
    } finally {
      await removeTempFiles(received.map((file) => file.path));
    }
  }

  @Get()
  async list(@Req() request: AuthenticatedRequest): Promise<{ videos: VideoDto[] }> {
    return { videos: await this.listVideos.execute(request.user.id) };
  }

  @Get(':id')
  async get(@Req() request: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string): Promise<VideoDto> {
    return this.getVideo.execute(request.user.id, id);
  }

  @Get(':id/download')
  async download(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    const { fileName, stream } = await this.downloadVideo.execute(request.user.id, id);
    return new StreamableFile(stream, {
      type: 'application/zip',
      disposition: `attachment; filename="${fileName.replace(/"/g, '')}"`,
    });
  }
}
