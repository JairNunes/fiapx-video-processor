import { VideoFailedEvent } from './notification';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

export function buildFailureEmail(event: VideoFailedEvent): EmailMessage {
  const name = escapeHtml(event.originalName);
  const reason = escapeHtml(event.reason);
  return {
    to: event.userEmail,
    subject: `FIAP X — falha ao processar "${event.originalName}"`,
    html: [
      '<!doctype html>',
      '<html lang="pt-BR"><body style="font-family: Arial, sans-serif; color: #222;">',
      '<h2>Não conseguimos processar o seu vídeo</h2>',
      `<p><strong>Arquivo:</strong> ${name}</p>`,
      `<p><strong>Motivo:</strong> ${reason}</p>`,
      '<p>Verifique se o arquivo não está corrompido e se está em um formato suportado (mp4, avi, mov, mkv ou webm) e envie-o novamente pela plataforma FIAP X.</p>',
      '<p>Se o problema persistir, responda este e-mail informando o nome do arquivo.</p>',
      '<p>Equipe FIAP X</p>',
      '</body></html>',
    ].join(''),
  };
}
