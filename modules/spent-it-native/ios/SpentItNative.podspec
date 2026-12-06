Pod::Spec.new do |s|
  s.name           = 'SpentItNative'
  s.version        = '1.0.0'
  s.summary        = 'Native Swift module for Spent It Siri App Intents and Apple Foundation Models'
  s.homepage       = 'https://github.com/joemcconnell/spent_it'
  s.license        = 'MIT'
  s.author         = 'Joe McConnell'
  s.platforms      = { :ios => '16.0' }
  s.swift_version  = '6.0'
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.{h,m,mm,swift}'
end
