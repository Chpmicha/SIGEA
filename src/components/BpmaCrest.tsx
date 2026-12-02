interface BpwaCrestProps {
  className?: string;
}

export function BpmACrest({ className = 'w-9 h-9' }: BpwaCrestProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M32 4L56 13V30C56 44.5 45.8 56.4 32 60C18.2 56.4 8 44.5 8 30V13L32 4Z"
        fill="#14532D"
        stroke="#0F172A"
        strokeWidth="2"
      />
      <path
        d="M32 9L51 16.2V30C51 41.8 42.8 51.6 32 54.8C21.2 51.6 13 41.8 13 30V16.2L32 9Z"
        fill="#166534"
        stroke="#BBF7D0"
        strokeWidth="1.2"
      />
      <path
        d="M32 15L22 28H28L20 38H29V47H35V38H44L36 28H42L32 15Z"
        fill="#F8FAFC"
      />
      <path d="M18 46H46" stroke="#FCD34D" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
