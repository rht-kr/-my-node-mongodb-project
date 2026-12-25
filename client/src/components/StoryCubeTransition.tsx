import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

type StoryCubeTransitionProps = {
    storyKey: string;
    direction: 1 | -1;
    children: ReactNode;
};

export default function StoryCubeTransition({ storyKey, direction, children }: StoryCubeTransitionProps) {
    const reducedMotion = useReducedMotion();
    const variants = {
        enter: (travelDirection: 1 | -1) => ({
            opacity: 0,
            rotateY: reducedMotion ? 0 : travelDirection > 0 ? 90 : -90,
            z: reducedMotion ? 0 : -55,
            transformOrigin: travelDirection > 0 ? 'left center' : 'right center',
        }),
        center: {
            opacity: 1,
            rotateY: 0,
            z: 0,
            transformOrigin: 'center center',
        },
        exit: (travelDirection: 1 | -1) => ({
            opacity: 0,
            rotateY: reducedMotion ? 0 : travelDirection > 0 ? -90 : 90,
            z: reducedMotion ? 0 : -55,
            transformOrigin: travelDirection > 0 ? 'right center' : 'left center',
        }),
    };

    return (
        <div className="story-cube-scene">
            <AnimatePresence initial={false} mode="wait" custom={direction}>
                <motion.div
                    key={storyKey}
                    className="story-cube-face"
                    custom={direction}
                    variants={variants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: reducedMotion ? 0.12 : 0.42, ease: [0.22, 0.61, 0.36, 1] }}
                >
                    {children}
                </motion.div>
            </AnimatePresence>
        </div>
    );
}
