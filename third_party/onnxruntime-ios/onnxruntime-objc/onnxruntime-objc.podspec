# Objective-C bindings of ONNX Runtime 1.24.2 (MIT), the same sources as Microsoft's onnxruntime-objc pod.
# The upstream pod (and its download.onnxruntime.ai host) is gone, so the sources are vendored here; copied
# from the community mirror of microsoft/onnxruntime-swift-package-manager (objectivec/ is byte-identical in
# three independent mirrors), without the tests, docs and the training API. See README.md.
Pod::Spec.new do |s|
  s.name         = 'onnxruntime-objc'
  s.version      = '1.24.2'
  s.summary      = 'ONNX Runtime Objective-C Pod'
  s.homepage     = 'https://github.com/microsoft/onnxruntime'
  s.license      = { :type => 'MIT', :file => 'LICENSE' }
  s.authors      = { 'ONNX Runtime' => 'onnxruntime@microsoft.com' }
  s.source       = { :http => 'file:///dev/null' } # local pod (:path in the Podfile); never fetched
  s.platforms    = { :ios => '15.1' }
  s.static_framework = true
  s.preserve_paths = 'LICENSE'
  s.dependency 'onnxruntime-c', '1.24.2'
  s.requires_arc = true
  s.compiler_flags = '-std=c++17', '-fobjc-arc-exceptions', '-Wall', '-Wextra'
  s.pod_target_xcconfig = {
    'HEADER_SEARCH_PATHS' => '"${PODS_TARGET_SRCROOT}/objectivec"',
    'OTHER_CPLUSPLUSFLAGS' => '-fvisibility=hidden -fvisibility-inlines-hidden'
  }
  s.public_header_files = 'objectivec/include/*.h'
  s.source_files = 'objectivec/*.{h,mm}', 'objectivec/include/*.h'
end
