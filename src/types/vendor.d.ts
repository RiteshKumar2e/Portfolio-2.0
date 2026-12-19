// Minimal typings for Granim, which ships none. Only what the site uses.

declare module "granim" {
  type Gradient = string[];
  interface GranimOptions {
    element: string | HTMLCanvasElement;
    direction?: "diagonal" | "left-right" | "top-bottom" | "radial" | "custom";
    isPausedWhenNotInView?: boolean;
    stateTransitionSpeed?: number;
    opacity?: number[];
    states: Record<string, { gradients: Gradient[]; transitionSpeed?: number; loop?: boolean }>;
  }
  export default class Granim {
    constructor(options: GranimOptions);
    play(): void;
    pause(): void;
    destroy(): void;
  }
}
