import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

const particles = [
    { x: -72, y: -56, rotate: -35 },
    { x: 68, y: -64, rotate: 28 },
    { x: -88, y: 18, rotate: 52 },
    { x: 84, y: 15, rotate: -42 },
    { x: -28, y: 82, rotate: 18 },
    { x: 38, y: 76, rotate: -24 },
];

type Heart3DProps = {
    trigger: number;
};

export default function Heart3D({ trigger }: Heart3DProps) {
    const [visible, setVisible] = useState(false);
    const reducedMotion = useReducedMotion();
    const previousTrigger = useRef(trigger);

    useEffect(() => {
        if (trigger === previousTrigger.current) return undefined;
        previousTrigger.current = trigger;
        if (!trigger) {
            setVisible(false);
            return undefined;
        }
        setVisible(true);
        const timeout = window.setTimeout(() => setVisible(false), 880);
        return () => window.clearTimeout(timeout);
    }, [trigger]);

    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    key={trigger}
                    className="heart-3d-burst"
                    aria-hidden="true"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: [0, 1, 1, 0] }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reducedMotion ? 0.18 : 0.86, ease: 'easeOut' }}
                >
                    {!reducedMotion && particles.map((particle, index) => (
                        <motion.span
                            key={index}
                            className="heart-3d-particle"
                            initial={{ opacity: 0, scale: 0.25, x: 0, y: 0, z: 0 }}
                            animate={{
                                opacity: [0, 1, 0],
                                scale: [0.25, 1, 0.45],
                                x: particle.x,
                                y: particle.y,
                                z: 65,
                                rotate: particle.rotate,
                            }}
                            transition={{ duration: 0.78, delay: index * 0.025, ease: 'easeOut' }}
                        >
                            ♥
                        </motion.span>
                    ))}
                    <motion.span
                        className="heart-3d-core"
                        initial={{ scale: 0.2, rotateY: -55, z: -80 }}
                        animate={reducedMotion
                            ? { scale: 1, rotateY: 0, z: 0 }
                            : { scale: [0.2, 1.28, 1], rotateY: [ -55, 18, 0 ], z: [-80, 45, 18] }}
                        transition={{ type: 'spring', stiffness: 260, damping: 13, mass: 0.7 }}
                    >
                        ♥
                    </motion.span>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
