import { useEffect, useRef } from "react";
import PropTypes from "prop-types";
import { createPortrait } from "./portrait-renderer";
import "./particle-portrait.css";

// The <img> stays in place for layout, screen readers and as the fallback when
// WebGL is unavailable or the visitor prefers reduced motion.
const ParticlePortrait = ({ src, alt }) => {
  const wrapperRef = useRef(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let destroy = null;

    const sync = () => {
      destroy?.();
      destroy = motion.matches ? null : createPortrait(wrapper, src);
    };

    sync();
    motion.addEventListener("change", sync);
    return () => {
      motion.removeEventListener("change", sync);
      destroy?.();
    };
  }, [src]);

  return (
    <span className="portrait" ref={wrapperRef}>
      <img src={src} alt={alt} />
    </span>
  );
};

ParticlePortrait.propTypes = {
  src: PropTypes.string.isRequired,
  alt: PropTypes.string.isRequired,
};

export default ParticlePortrait;
