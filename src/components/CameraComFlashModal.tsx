/* eslint-disable @next/next/no-img-element */
'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { X, Zap, ZapOff, Camera, RefreshCw, AlertTriangle } from 'lucide-react';
import { comprimirImagem } from '@/components/ScannerPromaxModal';

interface CameraComFlashModalProps {
  aoFechar: () => void;
  aoCapturar: (imagemBase64: string) => void;
  titulo?: string;
}

export function CameraComFlashModal({
  aoFechar,
  aoCapturar,
  titulo = 'Fotografar Folha',
}: CameraComFlashModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);

  const [flashSuportado, setFlashSuportado] = useState<boolean>(false);
  const [flashAtivo, setFlashAtivo] = useState<boolean>(true);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [capturando, setCapturando] = useState<boolean>(false);
  const [erroCamera, setErroCamera] = useState<string | null>(null);

  const pararStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {}
      });
      streamRef.current = null;
    }
  }, []);

  const aplicarTorch = useCallback(async (track: MediaStreamTrack, ligar: boolean) => {
    try {
      const capabilities = (track.getCapabilities ? track.getCapabilities() : {}) as Record<string, any>;
      if ('torch' in capabilities && capabilities.torch) {
        setFlashSuportado(true);
        await track.applyConstraints({
          advanced: [{ torch: ligar } as any],
        });
        setFlashAtivo(ligar);
        return true;
      }
      // Alguns dispositivos Android aceitam applyConstraints mesmo sem reportar torch em getCapabilities
      await track.applyConstraints({
        advanced: [{ torch: ligar } as any],
      });
      setFlashSuportado(true);
      setFlashAtivo(ligar);
      return true;
    } catch {
      setFlashSuportado(false);
      return false;
    }
  }, []);

  const iniciarCamera = useCallback(async () => {
    setCarregando(true);
    setErroCamera(null);
    pararStream();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCarregando(false);
      setErroCamera('Câmera ao vivo indisponível neste navegador. Use a câmera nativa abaixo.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        // Ativa o flash por padrão ao abrir a câmera
        const ok = await aplicarTorch(videoTrack, true);
        if (!ok) {
          // Segunda tentativa após estabilização do hardware de câmera no Android
          setTimeout(() => {
            if (streamRef.current && videoTrack.readyState === 'live') {
              aplicarTorch(videoTrack, true).catch(() => {});
            }
          }, 300);
        }
      }
    } catch (err: any) {
      console.warn('[CameraComFlashModal] Falha ao abrir câmera ao vivo:', err);
      setErroCamera('Permissão da câmera negada ou indisponível. Use o botão abaixo para abrir a câmera do aparelho.');
    } finally {
      setCarregando(false);
    }
  }, [aplicarTorch, pararStream]);

  useEffect(() => {
    iniciarCamera();
    return () => {
      pararStream();
    };
  }, [iniciarCamera, pararStream]);

  const handleAlternarFlash = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const proximo = !flashAtivo;
    await aplicarTorch(track, proximo);
  };

  const handleCapturarFoto = async () => {
    const video = videoRef.current;
    if (!video || capturando) return;

    setCapturando(true);
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(40);
    }

    try {
      const larguraOriginal = video.videoWidth || 1280;
      const alturaOriginal = video.videoHeight || 720;
      const maxDim = 1280;

      let largura = larguraOriginal;
      let altura = alturaOriginal;

      if (largura > maxDim || altura > maxDim) {
        if (largura > altura) {
          altura = Math.round((altura * maxDim) / largura);
          largura = maxDim;
        } else {
          largura = Math.round((largura * maxDim) / altura);
          altura = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = largura;
      canvas.height = altura;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Falha ao inicializar captura da imagem.');
      }

      ctx.drawImage(video, 0, 0, largura, altura);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.78);

      pararStream();
      aoCapturar(dataUrl);
    } catch (err) {
      console.error('[CameraComFlashModal] Erro ao capturar foto:', err);
      setCapturando(false);
    }
  };

  const handleFallbackArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCapturando(true);
    try {
      const comprimida = await comprimirImagem(file);
      pararStream();
      aoCapturar(comprimida);
    } catch (err) {
      console.error('Erro no fallback da câmera:', err);
      setCapturando(false);
    } finally {
      if (fallbackInputRef.current) fallbackInputRef.current.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black flex flex-col justify-between select-none">
      <input
        ref={fallbackInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFallbackArquivo}
        className="hidden"
      />

      {/* BARRA SUPERIOR */}
      <div className="relative z-10 flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/80 to-transparent">
        <button
          type="button"
          onClick={() => {
            pararStream();
            aoFechar();
          }}
          className="w-10 h-10 rounded-full bg-zinc-900/80 border border-zinc-700/80 text-white flex items-center justify-center active:scale-95 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center">
          <p className="text-xs font-bold text-white tracking-wide">{titulo}</p>
          <p className="text-[10px] text-amber-400 font-medium">
            {flashSuportado
              ? flashAtivo
                ? 'Flash ativado por padrão'
                : 'Flash desligado'
              : 'Enquadre a folha bem iluminada'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleAlternarFlash}
          disabled={!flashSuportado}
          title={flashAtivo ? 'Desligar Flash' : 'Ligar Flash'}
          className={`w-10 h-10 rounded-full border flex items-center justify-center transition active:scale-95 ${
            flashSuportado
              ? flashAtivo
                ? 'bg-amber-500 border-amber-400 text-black'
                : 'bg-zinc-900/80 border-zinc-700 text-zinc-300'
              : 'bg-zinc-900/50 border-zinc-800 text-zinc-600'
          }`}
        >
          {flashAtivo && flashSuportado ? (
            <Zap className="w-5 h-5 fill-current" />
          ) : (
            <ZapOff className="w-5 h-5" />
          )}
        </button>
      </div>

      {/* VIEWFINDER */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden bg-black">
        {carregando && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 text-zinc-300">
            <RefreshCw className="w-7 h-7 animate-spin text-amber-400" />
            <span className="text-xs font-medium">Abrindo câmera com flash...</span>
          </div>
        )}

        {erroCamera ? (
          <div className="px-6 text-center space-y-4 max-w-sm">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">{erroCamera}</p>
            <button
              type="button"
              onClick={() => fallbackInputRef.current?.click()}
              className="w-full py-3.5 px-4 bg-amber-500 hover:bg-amber-400 text-black font-bold text-sm rounded-xl flex items-center justify-center gap-2"
            >
              <Camera className="w-5 h-5" />
              <span>Abrir Câmera do Sistema</span>
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            {/* Guia visual de enquadramento da folha */}
            <div className="pointer-events-none absolute inset-6 sm:inset-12 border-2 border-amber-400/50 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
          </>
        )}
      </div>

      {/* BARRA INFERIOR / DISPARADOR */}
      <div className="relative z-10 px-6 py-6 bg-gradient-to-t from-black/90 via-black/70 to-transparent flex items-center justify-around">
        <button
          type="button"
          onClick={() => fallbackInputRef.current?.click()}
          className="px-3 py-2 rounded-xl bg-zinc-900/90 border border-zinc-700 text-zinc-300 text-xs font-semibold"
        >
          Câmera Nativa
        </button>

        {!erroCamera && (
          <button
            type="button"
            disabled={carregando || capturando}
            onClick={handleCapturarFoto}
            aria-label="Tirar foto"
            className="w-16 h-16 rounded-full bg-white border-4 border-amber-400 flex items-center justify-center active:scale-90 transition disabled:opacity-50 shadow-lg"
          >
            <div className="w-12 h-12 rounded-full bg-amber-500 flex items-center justify-center text-black">
              <Camera className="w-6 h-6" />
            </div>
          </button>
        )}

        <div className="w-20 text-right">
          {flashSuportado && (
            <button
              type="button"
              onClick={handleAlternarFlash}
              className="text-[11px] font-semibold text-amber-400"
            >
              {flashAtivo ? 'Flash ON' : 'Flash OFF'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
