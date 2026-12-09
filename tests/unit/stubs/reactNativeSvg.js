// Unit tests run without a React Native runtime: SVG components only need to exist, never to render
const Stub = () => null;
module.exports = new Proxy({ __esModule: true, default: Stub }, { get: (target, key) => (key in target ? target[key] : Stub) });
