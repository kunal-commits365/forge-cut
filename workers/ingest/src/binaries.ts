import ffmpeg from 'ffmpeg-static';
import ffprobe from 'ffprobe-static';
export const ffmpegPath=process.env.FFMPEG_PATH || ffmpeg;
export const ffprobePath=process.env.FFPROBE_PATH || ffprobe.path;

