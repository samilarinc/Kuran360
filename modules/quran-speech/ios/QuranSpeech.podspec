Pod::Spec.new do |s|
  s.name           = 'QuranSpeech'
  s.version        = '1.0.0'
  s.summary        = 'Speech recognition and topic search models on ONNX Runtime'
  s.description    = 'Microphone recording, audio decoding, the FastConformer Quran model and the E5 embedding model on ONNX Runtime'
  s.author         = 'Kuran360'
  s.homepage       = 'https://kuran360.com'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'CoreMedia'
  # The pod is vendored in third_party/onnxruntime-ios (Microsoft's pods are gone) and wired into the Podfile by
  # withOnnxRuntimePods in app.config.js. 1.24.2 is the newest release with sources and a binary we could verify;
  # Android runs onnxruntime-android 1.30.0.
  s.dependency 'onnxruntime-objc', '1.24.2'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
