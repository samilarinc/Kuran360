# ONNX Runtime 1.24.2 C/C++ xcframework (MIT). Microsoft's download.onnxruntime.ai stopped serving pod archives
# in November 2026, so the archive (Microsoft's pod-archive-onnxruntime-c-1.24.2.zip, SHA-256 below) is hosted
# on kuran360.com. See README.md.
Pod::Spec.new do |s|
  s.name         = 'onnxruntime-c'
  s.version      = '1.24.2'
  s.summary      = 'ONNX Runtime C/C++ Pod'
  s.homepage     = 'https://github.com/microsoft/onnxruntime'
  s.license      = { :type => 'MIT', :file => 'LICENSE' }
  s.authors      = { 'ONNX Runtime' => 'onnxruntime@microsoft.com' }
  s.source       = {
    :http => 'https://kuran360.com/deps/pod-archive-onnxruntime-c-1.24.2.zip',
    :sha256 => 'f7100a992d2a8135168c8afd831e6a58b465349101982aa58b3e11d36e600b54'
  }
  s.platforms    = { :ios => '15.1' }
  s.vendored_frameworks = 'onnxruntime.xcframework'
  s.static_framework = true
  s.weak_frameworks = 'CoreML'
  s.frameworks = 'CoreFoundation', 'Foundation', 'Network', 'Security', 'SystemConfiguration', 'UIKit'
  s.source_files = 'Headers/*.h'
  s.preserve_paths = 'LICENSE'
  s.libraries = 'c++'
  s.pod_target_xcconfig = { 'OTHER_CPLUSPLUSFLAGS' => '-fvisibility=hidden -fvisibility-inlines-hidden' }
end
