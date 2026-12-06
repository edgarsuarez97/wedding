import 'dart:async';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';
import 'package:wedding_g_and_e/ui/core/garden/garden_card.dart';
import 'package:wedding_g_and_e/ui/core/theme/app_theme.dart';

class VideoSection extends StatefulWidget {
  const VideoSection({super.key, required this.videoUrl});

  final String videoUrl;

  @override
  State<VideoSection> createState() => _VideoSectionState();
}

class _VideoSectionState extends State<VideoSection> {
  static const _previewDuration = Duration(seconds: 3);

  VideoPlayerController? _controller;
  bool _ready = false;
  bool _isInitializing = false;
  bool _isPreviewMode = true;
  bool _isRewindingPreview = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _initializeIfNeeded());
  }

  Future<void> _initializeIfNeeded() async {
    if (_ready || _isInitializing) {
      return;
    }
    setState(() => _isInitializing = true);
    VideoPlayerController? controller;
    try {
      controller = VideoPlayerController.asset(widget.videoUrl);
      await controller.setLooping(false);
      await controller.initialize();
      await controller.setVolume(0);
    } catch (_) {
      await controller?.dispose();
      if (!mounted) {
        return;
      }
      setState(() => _isInitializing = false);
      return;
    }

    if (!mounted) {
      await controller.dispose();
      return;
    }

    controller.addListener(_handlePreviewProgress);
    setState(() {
      _controller = controller;
      _ready = true;
      _isInitializing = false;
    });
    try {
      await controller.play();
    } catch (_) {
      // Si el navegador bloquea el autoplay, el control permite iniciarlo.
    }
  }

  void _handlePreviewProgress() {
    final controller = _controller;
    if (!_isPreviewMode ||
        _isRewindingPreview ||
        controller == null ||
        controller.value.position < _previewDuration) {
      return;
    }
    _isRewindingPreview = true;
    unawaited(_rewindPreview(controller));
  }

  Future<void> _rewindPreview(VideoPlayerController controller) async {
    try {
      await controller.seekTo(Duration.zero);
    } catch (_) {
      // El controlador puede haberse cerrado al salir de la página.
    } finally {
      _isRewindingPreview = false;
    }
  }

  @override
  void dispose() {
    _controller?.removeListener(_handlePreviewProgress);
    _controller?.dispose();
    super.dispose();
  }

  Future<void> _onPlayPressed() async {
    await _initializeIfNeeded();
    if (!mounted || !_ready || _controller == null) {
      return;
    }
    final controller = _controller!;
    if (_isPreviewMode) {
      setState(() => _isPreviewMode = false);
      await controller.setVolume(1);
      await controller.seekTo(Duration.zero);
      await controller.play();
    } else if (controller.value.isPlaying) {
      await controller.pause();
    } else {
      await controller.play();
    }
    if (mounted) {
      setState(() {});
    }
  }

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const GardenHeading(
          eyebrow: 'Video',
          title: 'Lo que nos ',
          accent: 'trajo hasta aquí',
        ),
        const SizedBox(height: 12),
        Text(
          'El sí más importante de nuestras vidas',
          style: textTheme.bodyLarge?.copyWith(color: AppTheme.inkSoft),
        ),
        const SizedBox(height: 16),
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: AspectRatio(
              aspectRatio: 9 / 16,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: Container(
                  color: Colors.black,
                  width: double.infinity,
                  child: _ready && _controller != null
                      ? Stack(
                          fit: StackFit.expand,
                          children: [
                            FittedBox(
                              fit: BoxFit.cover,
                              child: SizedBox(
                                width: _controller!.value.size.width,
                                height: _controller!.value.size.height,
                                child: VideoPlayer(_controller!),
                              ),
                            ),
                            if (_isPreviewMode)
                              Center(
                                child: IconButton.filled(
                                  tooltip: 'Reproducir video completo',
                                  onPressed: _onPlayPressed,
                                  iconSize: 42,
                                  style: IconButton.styleFrom(
                                    fixedSize: const Size(84, 84),
                                    backgroundColor: Colors.black.withValues(
                                      alpha: 0.62,
                                    ),
                                    foregroundColor: Colors.white,
                                  ),
                                  icon: const Icon(Icons.play_arrow_rounded),
                                ),
                              ),
                            if (!_isPreviewMode)
                              Align(
                                alignment: Alignment.bottomRight,
                                child: Padding(
                                  padding: const EdgeInsets.all(12),
                                  child: IconButton.filledTonal(
                                    tooltip: _controller!.value.isPlaying
                                        ? 'Pausar video'
                                        : 'Continuar video',
                                    onPressed: _onPlayPressed,
                                    icon: Icon(
                                      _controller!.value.isPlaying
                                          ? Icons.pause_rounded
                                          : Icons.play_arrow_rounded,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        )
                      : Center(
                          child: _isInitializing
                              ? const CircularProgressIndicator()
                              : IconButton(
                                  tooltip: 'Reproducir video',
                                  onPressed: _onPlayPressed,
                                  iconSize: 32,
                                  style: IconButton.styleFrom(
                                    fixedSize: const Size(74, 74),
                                    backgroundColor: Colors.white.withValues(
                                      alpha: 0.2,
                                    ),
                                    side: const BorderSide(
                                      color: Colors.white70,
                                    ),
                                  ),
                                  icon: const Icon(
                                    Icons.play_arrow_rounded,
                                    color: Colors.white,
                                  ),
                                ),
                        ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
