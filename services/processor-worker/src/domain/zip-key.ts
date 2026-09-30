export function zipKeyFor(userId: string, videoId: string): string {
  return `${userId}/${videoId}.zip`;
}
