# ONNX Runtime for iOS (vendored pods)

`modules/quran-speech` uses ONNX Runtime on iOS through the `onnxruntime-objc` pod. Microsoft's pods stopped
working in November 2026: `download.onnxruntime.ai` serves a `*.azureedge.net` certificate and 404s, and the
`microsoft/onnxruntime` and `microsoft/onnxruntime-swift-package-manager` GitHub repos are gone. So:

- `onnxruntime-objc/`: the Objective-C sources (1.24.2, MIT), without tests, docs and the training API. Copied from a
  community mirror of microsoft/onnxruntime-swift-package-manager; `objectivec/` is byte-identical in three
  independent mirrors (func25, hirobe, junghayoung02). A local pod (`:path`).
- `onnxruntime-c.podspec`: the C xcframework, Microsoft's `pod-archive-onnxruntime-c-1.24.2.zip` (52,138,597 bytes,
  SHA-256 `f7100a99...e600b54`, the same bytes in two independent mirrors: BasedHardware/omi and amrakshay/zoe-ai-assistant).
  It is served from `https://kuran360.com/deps/` (upload it by hand, see below); CocoaPods checks the SHA-256.

`withOnnxRuntimePods` in app.config.js adds both pods to the Podfile on prebuild.

The version is 1.24.2, not Android's 1.30.0: it is the newest one whose sources and binary we could get.

## Hosting the archive

```bash
# from the machine that has DEPLOY_TARGET in .env (the archive is not in git)
ssh <server> 'mkdir -p ~/quran/deps'
rsync -av pod-archive-onnxruntime-c-1.24.2.zip <server>:~/quran/deps/
sha256sum pod-archive-onnxruntime-c-1.24.2.zip   # f7100a992d2a8135168c8afd831e6a58b465349101982aa58b3e11d36e600b54
curl -sI https://kuran360.com/deps/pod-archive-onnxruntime-c-1.24.2.zip
```

`deploy.sh` rsyncs without `--delete`, so the file stays across web deploys.

## Moving to a newer version

If Microsoft's hosting comes back, delete this folder and `withOnnxRuntimePods`, and set the pod in
`QuranSpeech.podspec` back to a published version. Otherwise take the C xcframework from the NuGet package
`Microsoft.ML.OnnxRuntime` (`runtimes/ios/native/onnxruntime.xcframework.zip`) and the Objective-C sources from the
matching release of a mirror.
