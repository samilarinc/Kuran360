Pod::Spec.new do |s|
  s.name           = 'IhramNotification'
  s.version        = '1.0.0'
  s.summary        = 'Tells the next step of an umrah'
  s.description    = 'A quiet notification with the next step of the umrah while the app is not open'
  s.author         = 'Kuran360'
  s.homepage       = 'https://kuran360.com'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UserNotifications', 'UIKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
