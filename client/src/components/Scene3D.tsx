import { Canvas, useFrame } from '@react-three/fiber';
import { Float, MeshDistortMaterial } from '@react-three/drei';
import { Suspense, useEffect, useRef, useState } from 'react';
import { MathUtils, type Group } from 'three';

function FloatingScene() {
    const group = useRef<Group>(null);
    const pointer = useRef({ x: 0, y: 0 });

    useEffect(() => {
        const handlePointerMove = (event: PointerEvent) => {
            pointer.current.x = (event.clientX / window.innerWidth - 0.5) * 2;
            pointer.current.y = (event.clientY / window.innerHeight - 0.5) * 2;
        };
        window.addEventListener('pointermove', handlePointerMove, { passive: true });
        return () => window.removeEventListener('pointermove', handlePointerMove);
    }, []);

    useFrame((_, delta) => {
        if (!group.current) return;
        group.current.rotation.y = MathUtils.damp(group.current.rotation.y, pointer.current.x * 0.12, 3, delta);
        group.current.rotation.x = MathUtils.damp(group.current.rotation.x, pointer.current.y * -0.08, 3, delta);
    });

    return (
        <group ref={group}>
            <Float speed={1.2} rotationIntensity={0.16} floatIntensity={0.55}>
                <mesh position={[0.65, 0.1, 0]}>
                    <icosahedronGeometry args={[1.45, 4]} />
                    <MeshDistortMaterial
                        color="#b9e8dc"
                        roughness={0.16}
                        metalness={0.3}
                        distort={0.28}
                        speed={1.35}
                    />
                </mesh>
            </Float>
            <mesh rotation={[0.7, 0.1, -0.35]} position={[0.65, 0.1, -0.4]}>
                <torusGeometry args={[1.9, 0.018, 12, 96]} />
                <meshStandardMaterial color="#ef8d72" metalness={0.45} roughness={0.35} />
            </mesh>
            <mesh position={[-1.4, -1.15, 0.25]}>
                <sphereGeometry args={[0.16, 20, 20]} />
                <meshStandardMaterial color="#f4c95d" metalness={0.35} roughness={0.3} />
            </mesh>
        </group>
    );
}

export default function Scene3D() {
    const [disabled, setDisabled] = useState(true);

    useEffect(() => {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        const updateDeviceMode = () => {
            const device = navigator as Navigator & { deviceMemory?: number };
            const lowEndMobile = window.matchMedia('(max-width: 700px)').matches
                && ((device.deviceMemory ?? 4) <= 4 || (device.hardwareConcurrency || 4) <= 4);
            setDisabled(reducedMotion.matches || lowEndMobile);
        };

        updateDeviceMode();
        reducedMotion.addEventListener('change', updateDeviceMode);
        return () => reducedMotion.removeEventListener('change', updateDeviceMode);
    }, []);

    if (disabled) return null;

    return (
        <div className="auth-scene" aria-hidden="true">
            <Canvas
                camera={{ position: [0, 0, 5.5], fov: 48 }}
                dpr={[1, 1.35]}
                gl={{ alpha: true, antialias: false, powerPreference: 'low-power' }}
            >
                <ambientLight intensity={0.75} />
                <directionalLight position={[4, 5, 5]} intensity={1.4} />
                <pointLight position={[-3, -2, 3]} color="#ef8d72" intensity={1.1} />
                <Suspense fallback={null}>
                    <FloatingScene />
                </Suspense>
            </Canvas>
        </div>
    );
}
