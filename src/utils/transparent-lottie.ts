type LottieLayer = {
  ty?: number;
  sw?: number;
  sh?: number;
  sc?: string;
};

type LottieAnimation = {
  w: number;
  h: number;
  layers: LottieLayer[];
};

export function withoutWhiteCanvasBackground<T extends LottieAnimation>(
  animation: T,
): T {
  return Object.assign({}, animation, {
    layers: animation.layers.filter(
      (layer) =>
        !(
          layer.ty === 1 &&
          layer.sw === animation.w &&
          layer.sh === animation.h &&
          layer.sc?.toLowerCase() === '#f5f5f5'
        ),
    ),
  });
}
