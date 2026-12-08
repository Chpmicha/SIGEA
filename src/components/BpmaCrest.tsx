import { useState } from 'react';

interface BpwaCrestProps {
  className?: string;
}

export function BpmACrest({ className = 'w-12 h-12' }: BpwaCrestProps) {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return (
      <div
        className={`${className} rounded-md bg-emerald-900 text-white font-bold text-xs flex items-center justify-center shrink-0`}
        aria-label="Brasão do 2º BPMA"
      >
        2º
      </div>
    );
  }

  return (
    <img
      src="/assets/aistudio/S_mbolo_do_2BPMA_d53e304e.png"
      alt="Brasão do 2º Batalhão de Polícia Militar Ambiental"
      referrerPolicy="no-referrer"
      onError={() => setImgError(true)}
      className={`${className} block object-contain shrink-0`}
    />
  );
}
