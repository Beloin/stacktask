import 'dart:typed_data';
import 'dart:ui' show ImageDescriptor, ImageFilter, ImmutableBuffer;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/models/task_card.dart';
import 'package:stacktask_mobile/src/core/models/task_group.dart';
import 'package:stacktask_mobile/src/core/models/task_status.dart';
import 'package:stacktask_mobile/src/core/repositories/group_repository.dart';
import 'package:stacktask_mobile/src/core/repositories/note_repository.dart';
import 'package:stacktask_mobile/src/core/repositories/stack_repository.dart';
import 'package:stacktask_mobile/src/core/state/main_state.dart';
import 'package:stacktask_mobile/src/core/state/state_service.dart';
import 'package:stacktask_mobile/src/core/theme/app_theme.dart';
import 'package:stacktask_mobile/src/ui/view_models/stack_view_model.dart';
import 'package:stacktask_mobile/src/ui/screens/add_task_screen.dart';
import 'package:stacktask_mobile/src/ui/screens/diary_screen.dart';
import 'package:stacktask_mobile/src/ui/screens/task_description_screen.dart';
import 'package:stacktask_mobile/src/ui/widgets/card_stack_widget2.dart';
import 'package:stacktask_mobile/src/ui/widgets/empty_state_widget.dart';
import 'package:stacktask_mobile/src/ui/widgets/fab_widget.dart';
import 'package:stacktask_mobile/src/ui/widgets/group_picker_sheet.dart';
import 'package:stacktask_mobile/src/ui/widgets/groups_drawer.dart';
import 'package:stacktask_mobile/src/ui/widgets/header_widget.dart';
import 'package:stacktask_mobile/src/ui/widgets/notes_drawer.dart';
import 'package:stacktask_mobile/src/ui/widgets/task_detail_modal.dart';

class StackScreen extends StatelessWidget {
  final StateService stateService;

  const StackScreen({super.key, required this.stateService});

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<StackViewModel>(
      future: _createViewModel(stateService),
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
        return ChangeNotifierProvider.value(
          value: snapshot.data!,
          child: const _StackScreenBody(),
        );
      },
    );
  }

  Future<StackViewModel> _createViewModel(StateService stateService) async {
    final dbHelper = DatabaseHelper.instance;
    final db = await dbHelper.database;
    final stackRepository = StackRepository(database: db);
    final groupRepository = GroupRepository(
      database: db,
      stackRepository: stackRepository,
    );
    final noteRepository = NoteRepository(database: db);
    final initialGroupId = stateService.get<MainState>()?.group;
    final initialArchiveGroupFilter =
        stateService.get<MainState>()?.archiveGroupFilter;
    final vm = StackViewModel(
      repository: stackRepository,
      groupRepository: groupRepository,
      noteRepository: noteRepository,
      stateService: stateService,
      initialSelectedGroupId: initialGroupId,
      initialArchiveGroupFilter: initialArchiveGroupFilter,
    );
    await vm.bootstrap();
    return vm;
  }
}

class _StackScreenBody extends StatefulWidget {
  const _StackScreenBody();

  @override
  State<_StackScreenBody> createState() => _StackScreenBodyState();
}

class _StackScreenBodyState extends State<_StackScreenBody> {
  final ValueNotifier<double> _scrollOffset = ValueNotifier<double>(0);

  @override
  void dispose() {
    _scrollOffset.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<StackViewModel>(
      builder: (context, vm, _) {
        final isArchive = vm.isArchiveMode;
        final isDone = vm.archiveStatus == TaskStatus.done;
        final group = vm.selectedGroup();
        final wallpaperBytes = isArchive ? null : vm.wallpaperBytes;
        final showWallpaper = wallpaperBytes != null && group != null;
        final colors = isArchive
            ? (isDone
                ? const [
                    AppColors.doneBackground1,
                    AppColors.doneBackground2,
                    AppColors.doneBackground3,
                  ]
                : const [
                    AppColors.ignoredBackground1,
                    AppColors.ignoredBackground2,
                    AppColors.ignoredBackground3,
                  ])
            : const [
                AppColors.background1,
                AppColors.background2,
                AppColors.background3,
              ];

        return Scaffold(
          resizeToAvoidBottomInset: false,
          drawer: GroupsDrawer(
            onDiaryTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const DiaryScreen()),
            ),
          ),
          endDrawer: const NotesDrawer(),
          floatingActionButton:
              isArchive ? const SizedBox.shrink() : const _FabArea(),
          body: AnimatedContainer(
            duration: const Duration(milliseconds: 400),
            curve: Curves.easeOut,
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: colors,
              ),
            ),
            child: SafeArea(
              child: Stack(
                children: [
                  Positioned.fill(
                    child: IgnorePointer(
                      child: showWallpaper
                          ? _WallpaperLayer(
                              bytes: wallpaperBytes,
                              blurEnabled: group.blurEnabled,
                              blurStrength: group.blurStrength,
                              darkening: group.darkening,
                              scrollOffset: _scrollOffset,
                            )
                          : _buildAmbientOrbs(isArchive: isArchive),
                    ),
                  ),
                  _CardArea(
                    isArchive: isArchive,
                    scrollOffsetNotifier: _scrollOffset,
                  ),
                  const Align(
                    alignment: Alignment(-1.0, -0.6),
                    child: Padding(
                      padding: EdgeInsets.only(left: 12),
                      child: _DrawerHandle(),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildAmbientOrbs({required bool isArchive}) {
    return Stack(
      children: [
        _buildAmbientOrb(
          alignment: Alignment.topLeft,
          color: AppColors.accent,
          size: 200,
          opacity: isArchive ? 0.04 : 0.12,
        ),
        _buildAmbientOrb(
          alignment: Alignment.bottomRight,
          color: AppColors.tagPillPink,
          size: 180,
          opacity: isArchive ? 0.04 : 0.12,
        ),
        _buildAmbientOrb(
          alignment: Alignment.bottomLeft,
          color: AppColors.tagPillTeal,
          size: 160,
          opacity: isArchive ? 0.04 : 0.12,
        ),
      ],
    );
  }

  Widget _buildAmbientOrb({
    required Alignment alignment,
    required Color color,
    required double size,
    required double opacity,
  }) {
    return Align(
      alignment: alignment,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: color.withValues(alpha: opacity),
        ),
      ),
    );
  }
}

class _WallpaperLayer extends StatefulWidget {
  final Uint8List bytes;
  final bool blurEnabled;
  final double blurStrength;
  final double darkening;
  final ValueNotifier<double> scrollOffset;

  const _WallpaperLayer({
    required this.bytes,
    required this.blurEnabled,
    required this.blurStrength,
    required this.darkening,
    required this.scrollOffset,
  });

  @override
  State<_WallpaperLayer> createState() => _WallpaperLayerState();
}

class _WallpaperLayerState extends State<_WallpaperLayer> {
  static const double _overscanFactor = 1.15;
  static const double _parallaxFactor = 0.05;

  double? _imageAspect;

  @override
  void initState() {
    super.initState();
    _decodeImageAspect();
  }

  @override
  void didUpdateWidget(covariant _WallpaperLayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.bytes != oldWidget.bytes) {
      _decodeImageAspect();
    }
  }

  Future<void> _decodeImageAspect() async {
    final bytes = widget.bytes;
    double? aspect;
    try {
      final buffer = await ImmutableBuffer.fromUint8List(bytes);
      final descriptor = await ImageDescriptor.encoded(buffer);
      aspect = descriptor.width / descriptor.height;
      descriptor.dispose();
      buffer.dispose();
    } catch (_) {
      aspect = null;
    }
    if (!mounted) return;
    setState(() => _imageAspect = aspect);
  }

  double _boxHeightFor(double height, double width) {
    final minHeight = height * _overscanFactor;
    final aspect = _imageAspect;
    if (aspect == null || aspect <= 0) return minHeight;
    final fittedHeight = width / aspect;
    return fittedHeight > minHeight ? fittedHeight : minHeight;
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final height = constraints.maxHeight;
        final boxHeight = _boxHeightFor(height, constraints.maxWidth);
        final slack = (boxHeight - height) / 2.0;
        final image = Image.memory(
          widget.bytes,
          fit: BoxFit.cover,
          gaplessPlayback: true,
        );
        final blurred = widget.blurEnabled
            ? ImageFiltered(
                imageFilter: ImageFilter.blur(
                  sigmaX: widget.blurStrength,
                  sigmaY: widget.blurStrength,
                ),
                child: image,
              )
            : image;

        return ClipRect(
          child: Stack(
            children: [
              Positioned(
                top: -slack,
                left: 0,
                right: 0,
                height: boxHeight,
                child: AnimatedBuilder(
                  animation: widget.scrollOffset,
                  builder: (context, _) {
                    final dy = (widget.scrollOffset.value * _parallaxFactor)
                        .clamp(-slack, slack);
                    return Transform.translate(
                      offset: Offset(0, dy),
                      child: blurred,
                    );
                  },
                ),
              ),
              Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: widget.darkening),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _CardArea extends StatelessWidget {
  final bool isArchive;
  final ValueNotifier<double>? scrollOffsetNotifier;

  const _CardArea({
    required this.isArchive,
    this.scrollOffsetNotifier,
  });

  @override
  Widget build(BuildContext context) {
    return Consumer<StackViewModel>(
      builder: (context, vm, _) {
        final cards = isArchive ? vm.archivedCards : vm.cards;
        return Column(
          children: [
            HeaderWidget(
              groupName: vm.selectedGroupName,
              taskCount: isArchive
                  ? (vm.archiveStatus == TaskStatus.done
                      ? vm.doneCount
                      : vm.ignoredCount)
                  : vm.count,
            ),
            if (isArchive) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 0, 24, 12),
                child: _ArchiveSearchField(
                  onChanged: vm.updateArchiveSearch,
                ),
              ),
              _ArchiveGroupFilter(
                groups: vm.groups,
                selectedId: vm.archiveGroupFilter,
                onSelected: vm.setArchiveGroupFilter,
              ),
            ],
            Expanded(
              child: cards.isEmpty
                  ? const EmptyStateWidget()
                  : isArchive
                      ? CardStackWidget2(
                          cards: cards,
                          readOnly: true,
                          onCardTap: (i) =>
                              _openArchiveDetailModal(context, vm, i),
                        )
                      : CardStackWidget2(
                          cards: cards,
                          scrollOffsetNotifier: scrollOffsetNotifier,
                          onCardTap: (i) => _openTaskDetailModal(context, vm, i),
                          onSwipeLeft: (i) => vm.ignoreCardAt(i),
                          onSwipeRight: (i) => vm.markCardAsDone(i),
                          onMoveCard: (from, to) => vm.moveCardTo(from, to),
                        ),
            ),
          ],
        );
      },
    );
  }

  void _openTaskDetailModal(
    BuildContext context,
    StackViewModel vm,
    int index,
  ) {
    final card = vm.cards[index];
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (modalContext) => ChangeNotifierProvider.value(
        value: vm,
        child: _TaskDetailSheet(
          card: card,
          cardIndex: index,
        ),
      ),
    );
  }

  void _openArchiveDetailModal(
    BuildContext context,
    StackViewModel vm,
    int index,
  ) {
    final card = vm.archivedCards[index];
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (modalContext) => ChangeNotifierProvider.value(
        value: vm,
        child: _TaskDetailSheet(
          card: card,
          cardIndex: index,
          readOnly: true,
        ),
      ),
    );
  }
}

class _ArchiveSearchField extends StatefulWidget {
  final ValueChanged<String> onChanged;

  const _ArchiveSearchField({required this.onChanged});

  @override
  State<_ArchiveSearchField> createState() => _ArchiveSearchFieldState();
}

class _ArchiveSearchFieldState extends State<_ArchiveSearchField> {
  final TextEditingController _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: _controller,
      onChanged: widget.onChanged,
      style: const TextStyle(
        color: AppColors.textWhite,
        fontSize: 15,
        fontWeight: FontWeight.w500,
      ),
      decoration: InputDecoration(
        hintText: 'Search cards',
        hintStyle: const TextStyle(
          color: AppColors.textMuted,
          fontSize: 15,
        ),
        prefixIcon: const Icon(Icons.search, color: AppColors.textMuted),
        filled: true,
        fillColor: AppColors.inputFill,
        contentPadding: const EdgeInsets.symmetric(vertical: 12),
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
    );
  }
}

class _ArchiveGroupFilter extends StatelessWidget {
  final List<TaskGroup> groups;
  final String? selectedId;
  final ValueChanged<String?> onSelected;

  const _ArchiveGroupFilter({
    required this.groups,
    required this.selectedId,
    required this.onSelected,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: SizedBox(
        height: 36,
        child: ListView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 24),
          children: [
            _ArchiveFilterChip(
              label: 'All',
              isActive: selectedId == null,
              onTap: () => onSelected(null),
            ),
            for (final group in groups)
              _ArchiveFilterChip(
                label: group.name,
                isActive: selectedId == group.id,
                onTap: () => onSelected(group.id),
              ),
          ],
        ),
      ),
    );
  }
}

class _ArchiveFilterChip extends StatelessWidget {
  final String label;
  final bool isActive;
  final VoidCallback onTap;

  const _ArchiveFilterChip({
    required this.label,
    required this.isActive,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Material(
        color: isActive ? AppColors.accent : AppColors.inputFill,
        borderRadius: BorderRadius.circular(18),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: onTap,
          child: Container(
            alignment: Alignment.center,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            child: Text(
              label,
              style: TextStyle(
                color: isActive ? AppColors.textWhite : AppColors.textMuted,
                fontSize: 13,
                fontWeight: isActive ? FontWeight.w700 : FontWeight.w500,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _TaskDetailSheet extends StatelessWidget {
  final TaskCard card;
  final int cardIndex;
  final bool readOnly;

  const _TaskDetailSheet({
    required this.card,
    required this.cardIndex,
    this.readOnly = false,
  });

  @override
  Widget build(BuildContext context) {
    return Consumer<StackViewModel>(
      builder: (context, vm, _) {
        final liveCard = readOnly ? card : (vm.cardAt(cardIndex) ?? card);
        return GestureDetector(
          onTap: () => Navigator.of(context).pop(),
          behavior: HitTestBehavior.opaque,
          child: Container(
            color: Colors.black54,
            child: DraggableScrollableSheet(
              initialChildSize: 0.7,
              minChildSize: 0.5,
              maxChildSize: 0.9,
              builder: (context, scrollController) {
                return TaskDetailModal(
                  card: liveCard,
                  onDismiss: () => Navigator.of(context).pop(),
                  onDelete: readOnly
                      ? null
                      : () {
                          Navigator.of(context).pop();
                          context
                              .read<StackViewModel>()
                              .removeCardAt(cardIndex);
                        },
                  onEdit: readOnly
                      ? null
                      : () {
                          _openEditTaskModal(context, cardIndex);
                        },
                  onMove: readOnly
                      ? null
                      : () {
                          final vm = context.read<StackViewModel>();
                          GroupPickerSheet.show(
                            context,
                            groups: vm.groups,
                            currentGroupId: liveCard.groupId,
                            onSelected: (groupId) async {
                              final moved =
                                  await vm.moveCardToGroup(liveCard.id, groupId);
                              if (moved && context.mounted) {
                                Navigator.of(context).pop();
                              }
                            },
                          );
                        },
                  onExpandDescription: readOnly
                      ? null
                      : () {
                          _openDescriptionScreen(context, liveCard);
                        },
                );
              },
            ),
          ),
        );
      },
    );
  }

  void _openDescriptionScreen(BuildContext context, TaskCard card) {
    final vm = context.read<StackViewModel>();
    vm.openModal();
    Navigator.of(context)
        .push(
          MaterialPageRoute(
            builder: (_) => TaskDescriptionScreen(
              initialDescription: card.description,
              onSave: (description) async {
                await vm.updateCard(
                  id: card.id,
                  title: card.title,
                  tag: card.tag,
                  description: description,
                  timeEstimate: card.timeEstimate,
                  priority: card.priority,
                );
              },
            ),
          ),
        )
        .whenComplete(() {
      vm.closeModal();
    });
  }

  void _openEditTaskModal(BuildContext context, int index) {
    final vm = context.read<StackViewModel>();
    final currentCard = vm.cards[index];
    vm.openModal();
    Navigator.of(context)
        .push(
          MaterialPageRoute(
            builder: (_) => AddTaskScreen(vm: vm, editing: currentCard),
          ),
        )
        .whenComplete(() {
      vm.closeModal();
    });
  }
}

class _FabArea extends StatelessWidget {
  const _FabArea();

  @override
  Widget build(BuildContext context) {
    return Consumer<StackViewModel>(
      builder: (context, vm, _) {
        return FabStack(
          onAddTap: () => _openAddTaskModal(context, vm),
          onNotesTap: () => Scaffold.of(context).openEndDrawer(),
        );
      },
    );
  }

  void _openAddTaskModal(BuildContext context, StackViewModel vm) {
    vm.openModal();
    Navigator.of(context)
        .push(
          MaterialPageRoute(
            builder: (_) => AddTaskScreen(vm: vm),
          ),
        )
        .whenComplete(() {
      vm.closeModal();
    });
  }
}

class _DrawerHandle extends StatelessWidget {
  const _DrawerHandle();

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.black.withValues(alpha: 0.45),
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: () => Scaffold.of(context).openDrawer(),
        child: const SizedBox(
          width: 44,
          height: 44,
          child: Icon(
            Icons.menu_rounded,
            color: AppColors.textWhite,
            size: 22,
          ),
        ),
      ),
    );
  }
}