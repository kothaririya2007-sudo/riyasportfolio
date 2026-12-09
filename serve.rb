# A tiny local web server for the finished site in the "dist" folder.
# It uses the Ruby that comes with macOS, so there is nothing to install.
require 'webrick'

types = WEBrick::HTTPUtils::DefaultMimeTypes.merge(
  'js' => 'text/javascript',
  'css' => 'text/css',
  'svg' => 'image/svg+xml',
  'mp4' => 'video/mp4'
)

port = 8000
begin
  server = WEBrick::HTTPServer.new(
    BindAddress: '127.0.0.1', # this laptop only
    Port: port,
    DocumentRoot: File.join(__dir__, 'dist'),
    MimeTypes: types,
    AccessLog: [],
    Logger: WEBrick::Log.new($stderr, WEBrick::Log::FATAL),
    StartCallback: lambda {
      url = "http://127.0.0.1:#{port}"
      puts "The portfolio is open at #{url}"
      system('open', url)
    }
  )
rescue Errno::EADDRINUSE
  port += 1 # something else is using this one, try the next
  retry if port < 8020
  raise
end

trap('INT') { server.shutdown }
server.start
