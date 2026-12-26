Pod::Spec.new do |s|
  s.name           = 'TawafTracker'
  s.version        = '1.0.0'
  s.summary        = 'Location and motion for counting tawaf laps'
  s.description    = 'Location and motion updates that go on with the screen off, for counting the laps of a tawaf'
  s.author         = 'Kuran360'
  s.homepage       = 'https://kuran360.com'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'CoreLocation', 'CoreMotion', 'UserNotifications', 'UIKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
