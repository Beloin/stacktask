import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import 'package:stacktask_mobile/src/core/models/task_group.dart';
import 'package:stacktask_mobile/src/core/theme/app_theme.dart';

typedef WallpaperSaveCallback = Future<bool> Function({
  required String groupId,
  String? newImageSourcePath,
  bool removeImage,
  required bool blurEnabled,
  required double blurStrength,
  required double darkening,
});

class WallpaperEditorSheet extends StatefulWidget {
  static const double _maxBlurStrength = 25.0;
  static const double _maxDarkening = 0.9;
  static const double _previewHeight = 220.0;

  final TaskGroup group;
  final Future<Uint8List?> Function(TaskGroup group) previewLoader;
  final WallpaperSaveCallback onSave;

  const WallpaperEditorSheet({
    super.key,
    required this.group,
    required this.previewLoader,
    required this.onSave,
  });

  @override
  State<WallpaperEditorSheet> createState() => _WallpaperEditorSheetState();
}

class _WallpaperEditorSheetState extends State<WallpaperEditorSheet> {
  String? _pickedPath;
  bool _removed = false;
  late bool _blurEnabled = widget.group.blurEnabled;
  late double _blurStrength = widget.group.blurStrength;
  late double _darkening = widget.group.darkening;
  late final Future<Uint8List?> _existingPreview =
      widget.group.wallpaperUri == null
          ? Future.value(null)
          : widget.previewLoader(widget.group);
  bool _saving = false;

  bool get _hasImage =>
      _pickedPath != null || (!_removed && widget.group.wallpaperUri != null);

  Future<void> _pickImage() async {
    final picked = await ImagePicker().pickImage(
      source: ImageSource.gallery,
    );
    if (picked == null) return;
    setState(() {
      _pickedPath = picked.path;
      _removed = false;
    });
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    final ok = await widget.onSave(
      groupId: widget.group.id,
      newImageSourcePath: _pickedPath,
      removeImage: _removed,
      blurEnabled: _blurEnabled,
      blurStrength: _blurStrength,
      darkening: _darkening,
    );
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop();
    } else {
      setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Wallpaper',
              style: TextStyle(
                color: AppColors.textWhite,
                fontSize: 18,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 16),
            _buildPreview(),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: _ActionButton(
                    icon: Icons.photo_library_outlined,
                    label: 'Choose image',
                    onTap: _pickImage,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _ActionButton(
                    icon: Icons.delete_outline,
                    label: 'Remove',
                    enabled: _hasImage,
                    onTap: () => setState(() {
                      _pickedPath = null;
                      _removed = true;
                    }),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text(
                'Blur',
                style: TextStyle(
                  color: AppColors.textWhite,
                  fontWeight: FontWeight.w600,
                ),
              ),
              value: _blurEnabled,
              activeColor: AppColors.accent,
              onChanged: (value) => setState(() => _blurEnabled = value),
            ),
            if (_blurEnabled) _buildSlider(
              label: 'Blur strength',
              value: _blurStrength,
              max: WallpaperEditorSheet._maxBlurStrength,
              display: _blurStrength.round().toString(),
              onChanged: (v) => setState(() => _blurStrength = v),
            ),
            _buildSlider(
              label: 'Darken',
              value: _darkening,
              max: WallpaperEditorSheet._maxDarkening,
              display: _darkening.toStringAsFixed(2),
              onChanged: (v) => setState(() => _darkening = v),
            ),
            const SizedBox(height: 8),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.accent,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              onPressed: _saving ? null : _save,
              child: _saving
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text(
                      'Save',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPreview() {
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: SizedBox(
        height: WallpaperEditorSheet._previewHeight,
        width: double.infinity,
        child: _buildPreviewContent(),
      ),
    );
  }

  Widget _applyEffects(Widget image) {
    return Stack(
      children: [
        Positioned.fill(
          child: _blurEnabled
              ? ImageFiltered(
                  imageFilter: ImageFilter.blur(
                    sigmaX: _blurStrength,
                    sigmaY: _blurStrength,
                  ),
                  child: image,
                )
              : image,
        ),
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: Colors.black.withValues(alpha: _darkening),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildPreviewContent() {
    if (_pickedPath != null) {
      return _applyEffects(
        Image.file(
          File(_pickedPath!),
          fit: BoxFit.contain,
        ),
      );
    }
    if (_removed || widget.group.wallpaperUri == null) {
      return Container(
        color: AppColors.inputFill,
        alignment: Alignment.center,
        child: const Text(
          'No wallpaper set',
          style: TextStyle(color: AppColors.textMuted, fontSize: 14),
        ),
      );
    }
    return FutureBuilder<Uint8List?>(
      future: _existingPreview,
      builder: (context, snapshot) {
        final bytes = snapshot.data;
        if (bytes == null) {
          return Container(
            color: AppColors.inputFill,
            alignment: Alignment.center,
            child: snapshot.hasError
                ? const Text(
                    'Failed to load wallpaper',
                    style: TextStyle(color: AppColors.textMuted, fontSize: 14),
                  )
                : const SizedBox(
                    width: 24,
                    height: 24,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
          );
        }
        return _applyEffects(
          Image.memory(bytes, fit: BoxFit.contain),
        );
      },
    );
  }

  Widget _buildSlider({
    required String label,
    required double value,
    required double max,
    required String display,
    required ValueChanged<double> onChanged,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4),
          child: Row(
            children: [
              Text(
                label,
                style: const TextStyle(
                  color: AppColors.textWhite,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const Spacer(),
              Text(
                display,
                style: const TextStyle(
                  color: AppColors.textMuted,
                  fontSize: 13,
                ),
              ),
            ],
          ),
        ),
        Slider(
          value: value.clamp(0.0, max),
          max: max,
          activeColor: AppColors.accent,
          onChanged: onChanged,
        ),
      ],
    );
  }
}

class _ActionButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool enabled;
  final VoidCallback onTap;

  const _ActionButton({
    required this.icon,
    required this.label,
    this.enabled = true,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final color = enabled ? AppColors.textWhite : AppColors.textMuted;
    return Material(
      color: AppColors.inputFill,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: enabled ? onTap : null,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, color: color, size: 20),
              const SizedBox(width: 8),
              Flexible(
                child: Text(
                  label,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: color,
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
