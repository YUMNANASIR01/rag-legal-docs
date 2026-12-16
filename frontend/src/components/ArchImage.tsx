/**
 * Pointed-arch image. The drop shadow lives on the wrapper because a
 * clip-path on the <img> itself would clip its own shadow.
 */
export default function ArchImage({
  src,
  alt,
  className = "",
  imgClassName = "",
  eager = false,
}: {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  eager?: boolean;
}) {
  return (
    <div className={`drop-shadow-[0_24px_28px_rgba(3,26,16,.35)] ${className}`}>
      <img
        src={src}
        alt={alt}
        width={600}
        height={760}
        loading={eager ? "eager" : "lazy"}
        className={`arch block w-full ${imgClassName}`}
      />
    </div>
  );
}
