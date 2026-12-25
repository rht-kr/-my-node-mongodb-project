import {
    motion,
    useMotionTemplate,
    useMotionValue,
    useReducedMotion,
    useSpring,
    useTransform,
} from 'framer-motion';
import type { MouseEventHandler, PointerEventHandler, ReactNode } from 'react';

type TiltCardProps = {
    children: ReactNode;
    className?: string;
    maxTilt?: number;
    onClick?: MouseEventHandler<HTMLDivElement>;
};

const springConfig = { stiffness: 180, damping: 22, mass: 0.45 };

export default function TiltCard({
    children,
    className = '',
    maxTilt = 5,
    onClick,
}: TiltCardProps) {
    const reducedMotion = useReducedMotion();
    const pointerX = useMotionValue(0);
    const pointerY = useMotionValue(0);
    const rotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [maxTilt, -maxTilt]), springConfig);
    const rotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-maxTilt, maxTilt]), springConfig);
    const glareX = useTransform(pointerX, [-0.5, 0.5], [0, 100]);
    const glareY = useTransform(pointerY, [-0.5, 0.5], [0, 100]);
    const glareOpacity = useTransform(pointerX, [-0.5, 0, 0.5], [0.22, 0.04, 0.22]);
    const glare = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgba(255,255,255,.5), transparent 48%)`;

    const handlePointerMove: PointerEventHandler<HTMLDivElement> = (event) => {
        if (reducedMotion || event.pointerType === 'touch') return;
        const bounds = event.currentTarget.getBoundingClientRect();
        pointerX.set((event.clientX - bounds.left) / bounds.width - 0.5);
        pointerY.set((event.clientY - bounds.top) / bounds.height - 0.5);
    };

    const handlePointerLeave: PointerEventHandler<HTMLDivElement> = () => {
        pointerX.set(0);
        pointerY.set(0);
    };

    return (
        <motion.div
            className={`tilt-card ${className}`.trim()}
            onClick={onClick}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            style={{
                rotateX: reducedMotion ? 0 : rotateX,
                rotateY: reducedMotion ? 0 : rotateY,
                transformPerspective: 1000,
                transformStyle: 'preserve-3d',
            }}
        >
            <div className="tilt-card-content">{children}</div>
            {!reducedMotion && <motion.span className="tilt-card-glare" aria-hidden="true" style={{ background: glare, opacity: glareOpacity }} />}
        </motion.div>
    );
}
