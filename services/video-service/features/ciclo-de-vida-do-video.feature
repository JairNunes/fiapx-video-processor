# language: pt
Funcionalidade: Ciclo de vida do vídeo enviado
  Como usuário autenticado da FIAP X
  Quero enviar um vídeo e acompanhar o processamento
  Para baixar o zip com os frames ou saber que falhou

  Contexto:
    Dado que a usuária "ana@fiapx.local" está autenticada

  Cenário: Vídeo processado com sucesso
    Quando ela envia o vídeo "aula.mp4"
    Então o vídeo "aula.mp4" fica com status "PENDING"
    E um evento "video.uploaded" é publicado com attempt 1
    Quando o worker publica "video.processing.started" para o vídeo "aula.mp4"
    Então o vídeo "aula.mp4" fica com status "PROCESSING"
    Quando o worker publica "video.processed" para o vídeo "aula.mp4" com 42 frames
    Então o vídeo "aula.mp4" fica com status "DONE"
    E o vídeo "aula.mp4" tem 42 frames e link de download
    E ela consegue baixar "frames_aula.zip"

  Cenário: Vídeo com falha no processamento
    Quando ela envia o vídeo "corrompido.avi"
    Então o vídeo "corrompido.avi" fica com status "PENDING"
    Quando o worker publica "video.failed" para o vídeo "corrompido.avi" com motivo "nenhum frame extraído"
    Então o vídeo "corrompido.avi" fica com status "FAILED"
    E a mensagem de erro do vídeo "corrompido.avi" é "nenhum frame extraído"

  Cenário: Evento atrasado não regride um vídeo concluído
    Quando ela envia o vídeo "aula.mp4"
    E o worker publica "video.processed" para o vídeo "aula.mp4" com 10 frames
    E o worker publica "video.processing.started" para o vídeo "aula.mp4"
    Então o vídeo "aula.mp4" fica com status "DONE"
