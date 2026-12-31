import 'package:flutter/material.dart';

import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/repositories/diary_repository.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';
import 'package:stacktask_mobile/src/core/services/diary_service.dart';
import 'package:stacktask_mobile/src/core/theme/app_theme.dart';
import 'package:stacktask_mobile/src/ui/view_models/diary_view_model.dart';
import 'package:stacktask_mobile/src/ui/widgets/markdown_view.dart';

class DiaryScreen extends StatelessWidget {
  const DiaryScreen({super.key, this.viewModel});

  final DiaryViewModel? viewModel;

  @override
  Widget build(BuildContext context) {
    final vm = viewModel;
    if (vm != null) return _DiaryScreenBody(vm: vm);

    return FutureBuilder<DiaryViewModel>(
      future: _createViewModel(),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return Scaffold(
            body: Center(child: Text('Error: ${snapshot.error}')),
          );
        }
        if (!snapshot.hasData) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }
        return _DiaryScreenBody(vm: snapshot.data!);
      },
    );
  }

  Future<DiaryViewModel> _createViewModel() async {
    final repo = DiaryRepository(database: await DatabaseHelper.instance.database);
    final vm = DiaryViewModel(repository: repo);
    await vm.loadVisibleDay();
    return vm;
  }
}

class _DiaryScreenBody extends StatefulWidget {
  final DiaryViewModel vm;

  const _DiaryScreenBody({required this.vm});

  @override
  State<_DiaryScreenBody> createState() => _DiaryScreenBodyState();
}

class _DiaryScreenBodyState extends State<_DiaryScreenBody> {
  late final PageController _pageController;
  final TextEditingController _composer = TextEditingController();
  late int _currentPage;

  @override
  void initState() {
    super.initState();
    _currentPage = widget.vm.page;
    _pageController = PageController(initialPage: _currentPage);
  }

  @override
  void dispose() {
    _pageController.dispose();
    _composer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final vm = widget.vm;
    return Scaffold(
      resizeToAvoidBottomInset: true,
      backgroundColor: AppColors.background1,
      appBar: _buildHeader(vm),
      body: Column(
        children: [
          Expanded(
            child: PageView.builder(
              controller: _pageController,
              onPageChanged: (page) {
                setState(() => _currentPage = page);
                vm.setPage(page);
              },
              itemBuilder: (context, page) => _DiaryDayView(
                day: vm.dayForPage(page),
                vm: vm,
                onLongPressEntry: (entry) => _showEntryActions(context, entry),
              ),
            ),
          ),
          ListenableBuilder(
            listenable: vm,
            builder: (context, _) {
              final error = vm.lastError;
              if (error == null) return const SizedBox.shrink();
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Text(
                  '${error.message}',
                  style: const TextStyle(
                    color: AppColors.danger,
                    fontSize: 12,
                  ),
                ),
              );
            },
          ),
          _buildComposer(vm),
        ],
      ),
    );
  }

  AppBar _buildHeader(DiaryViewModel vm) {
    return AppBar(
      backgroundColor: AppColors.modalBackground,
      leading: IconButton(
        icon: const Icon(Icons.arrow_back),
        tooltip: 'Back',
        onPressed: () => Navigator.of(context).pop(),
      ),
      title: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Diary',
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w800,
              color: AppColors.textWhite,
            ),
          ),
          Text(
            vm.labelForDay(vm.dayForPage(_currentPage)),
            style: const TextStyle(
              fontSize: 12,
              color: AppColors.textMuted,
            ),
          ),
        ],
      ),
      actions: [
        IconButton(
          icon: const Icon(Icons.chevron_left),
          tooltip: 'Previous day',
          onPressed: () => _goToPage(_currentPage - 1),
        ),
        IconButton(
          icon: const Icon(Icons.chevron_right),
          tooltip: 'Next day',
          onPressed: () => _goToPage(_currentPage + 1),
        ),
      ],
    );
  }

  Widget _buildComposer(DiaryViewModel vm) {
    return Container(
      decoration: const BoxDecoration(
        color: AppColors.modalBackground,
        border: Border(top: BorderSide(color: AppColors.inputBorder)),
      ),
      padding: EdgeInsets.fromLTRB(
        16,
        8,
        16,
        8 + MediaQuery.viewPaddingOf(context).bottom,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Expanded(
            child: TextField(
              controller: _composer,
              keyboardType: TextInputType.multiline,
              minLines: 1,
              maxLines: 4,
              textInputAction: TextInputAction.newline,
              style: const TextStyle(
                color: AppColors.textWhite,
                fontSize: 15,
              ),
              decoration: InputDecoration(
                hintText: 'Write a diary entry...',
                hintStyle: const TextStyle(color: AppColors.textMuted),
                filled: true,
                fillColor: AppColors.inputFill,
                contentPadding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(18),
                  borderSide: const BorderSide(color: AppColors.inputBorder),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(18),
                  borderSide: BorderSide(
                    color: AppColors.accentLight.withValues(alpha: 0.6),
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(width: 8),
          IconButton(
            onPressed: () => _send(vm),
            icon: const Icon(Icons.send),
            tooltip: 'Send',
            style: IconButton.styleFrom(
              backgroundColor: AppColors.accent,
              foregroundColor: AppColors.textWhite,
            ),
          ),
        ],
      ),
    );
  }

  void _goToPage(int page) {
    _pageController.animateToPage(
      page,
      duration: const Duration(milliseconds: 250),
      curve: Curves.easeOut,
    );
    setState(() => _currentPage = page);
    widget.vm.setPage(page);
  }

  Future<void> _send(DiaryViewModel vm) async {
    vm.clearError();
    final text = _composer.text;
    if (DiaryService.normalizeContent(text) case Failure()) return;
    if (await vm.send(text)) _composer.clear();
  }

  void _showEntryActions(BuildContext context, DiaryEntry entry) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: AppColors.modalBackground,
      builder: (_) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.edit, color: AppColors.accentLight),
              title: const Text(
                'Edit',
                style: TextStyle(color: AppColors.textWhite, fontSize: 16),
              ),
              onTap: () {
                Navigator.of(context).pop();
                _showEditSheet(context, entry);
              },
            ),
            ListTile(
              leading: const Icon(Icons.delete, color: AppColors.danger),
              title: const Text(
                'Delete',
                style: TextStyle(color: AppColors.danger, fontSize: 16),
              ),
              onTap: () {
                Navigator.of(context).pop();
                _confirmDelete(context, entry);
              },
            ),
          ],
        ),
      ),
    );
  }

  void _showEditSheet(BuildContext context, DiaryEntry entry) {
    final controller = TextEditingController(text: entry.content);
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.modalBackground,
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.fromLTRB(
          20,
          20,
          20,
          20 + MediaQuery.viewInsetsOf(sheetContext).bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Edit entry',
              style: TextStyle(
                color: AppColors.textWhite,
                fontSize: 18,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: controller,
              autofocus: true,
              minLines: 1,
              maxLines: 5,
              style: const TextStyle(color: AppColors.textWhite, fontSize: 15),
              decoration: InputDecoration(
                filled: true,
                fillColor: AppColors.inputFill,
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: const BorderSide(color: AppColors.inputBorder),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: BorderSide(
                    color: AppColors.accentLight.withValues(alpha: 0.6),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            ElevatedButton(
              onPressed: () async {
                if (await widget.vm.edit(entry.id, controller.text)) {
                  if (context.mounted) Navigator.of(context).pop();
                }
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.accent,
                foregroundColor: AppColors.textWhite,
              ),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _confirmDelete(BuildContext context, DiaryEntry entry) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        backgroundColor: AppColors.modalBackground,
        title: const Text(
          'Delete entry?',
          style: TextStyle(color: AppColors.textWhite, fontSize: 18),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text(
              'Delete',
              style: TextStyle(color: AppColors.danger),
            ),
          ),
        ],
      ),
    );
    if (confirmed == true) await widget.vm.delete(entry.id);
  }
}

class _DiaryDayView extends StatelessWidget {
  final DateTime day;
  final DiaryViewModel vm;
  final void Function(DiaryEntry entry) onLongPressEntry;

  const _DiaryDayView({
    required this.day,
    required this.vm,
    required this.onLongPressEntry,
  });

  @override
  Widget build(BuildContext context) {
    final dayKey = DiaryService.formatDayKey(day);
    return ListenableBuilder(
      listenable: vm,
      builder: (context, _) {
        if (vm.loadedDayKey != dayKey) {
          return const SizedBox.shrink();
        }
        final entries = vm.entries;
        if (entries.isEmpty) {
          return const Center(child: Text('No entries for this day'));
        }
        return ListView.builder(
          reverse: true,
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          itemCount: entries.length,
          itemBuilder: (context, i) {
            final entry = entries[entries.length - 1 - i];
            return _DiaryEntryRow(
              entry: entry,
              onLongPress: () => onLongPressEntry(entry),
            );
          },
        );
      },
    );
  }
}

class _DiaryEntryRow extends StatelessWidget {
  final DiaryEntry entry;
  final VoidCallback onLongPress;

  const _DiaryEntryRow({
    required this.entry,
    required this.onLongPress,
  });

  @override
  Widget build(BuildContext context) {
    final local = entry.createdAt.toLocal();
    final time = '${local.hour.toString().padLeft(2, '0')}:'
        '${local.minute.toString().padLeft(2, '0')}';
    return GestureDetector(
      onLongPress: onLongPress,
      child: Align(
        alignment: Alignment.centerRight,
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: MediaQuery.sizeOf(context).width * 0.8,
          ),
          child: Container(
            margin: const EdgeInsets.symmetric(vertical: 5),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: AppColors.accent.withValues(alpha: 0.35),
              borderRadius: const BorderRadius.only(
                topLeft: Radius.circular(16),
                topRight: Radius.circular(16),
                bottomLeft: Radius.circular(16),
                bottomRight: Radius.circular(4),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Align(
                  alignment: Alignment.centerLeft,
                  child: MarkdownView(data: entry.content, selectable: false),
                ),
                const SizedBox(height: 4),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (entry.isEdited) ...[
                      const Text(
                        'edited',
                        style: TextStyle(
                          color: AppColors.textMuted,
                          fontSize: 10,
                        ),
                      ),
                      const SizedBox(width: 6),
                    ],
                    Text(
                      time,
                      style: const TextStyle(
                        color: AppColors.textMuted,
                        fontSize: 10,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
