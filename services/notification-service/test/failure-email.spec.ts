import { buildFailureEmail, escapeHtml } from '../src/domain/failure-email';
import { failedEvent } from './fixtures';

describe('buildFailureEmail', () => {
  it('monta assunto, destinatário e corpo em português', () => {
    const email = buildFailureEmail(failedEvent);

    expect(email.to).toBe('aluno@fiapx.local');
    expect(email.subject).toBe('FIAP X — falha ao processar "aula-01.mp4"');
    expect(email.html).toContain('aula-01.mp4');
    expect(email.html).toContain('ffmpeg não extraiu nenhum frame');
    expect(email.html).toContain('envie-o novamente');
  });

  it('escapa HTML vindo do nome e do motivo', () => {
    const email = buildFailureEmail({ ...failedEvent, originalName: '<b>x</b>.mp4', reason: `a & "b" 'c'` });

    expect(email.html).toContain('&lt;b&gt;x&lt;/b&gt;.mp4');
    expect(email.html).toContain('a &amp; &quot;b&quot; &#39;c&#39;');
    expect(email.html).not.toContain('<b>x</b>');
  });

  it('escapeHtml mantém texto sem caracteres especiais', () => {
    expect(escapeHtml('video.mp4')).toBe('video.mp4');
  });
});
